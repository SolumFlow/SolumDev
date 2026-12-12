import { afterEach, expect, test } from "bun:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runQueueCommand } from "./run-queue-command";

const roots: string[] = [];
afterEach(async () => {
	await Promise.all(
		roots.splice(0).map((root) => rm(root, { recursive: true, force: true })),
	);
});

async function script(body: string) {
	const dir = await mkdtemp(join(tmpdir(), "queue-command-"));
	roots.push(dir);
	const path = join(dir, "command.sh");
	await writeFile(path, `#!/bin/bash\n${body}\n`, { mode: 0o755 });
	return { dir, path };
}

const options = (cwd: string, timeoutMs = 2_000, maxBytes = 1_024) => ({
	cwd,
	env: { PATH: process.env.PATH ?? "" },
	timeoutMs,
	maxBytes,
});

test("hands back what the command printed and its exit code", async () => {
	const { dir, path } = await script('echo "{\\"ok\\":true}"; echo note >&2');
	const result = await runQueueCommand([path], options(dir));
	expect(result).toMatchObject({
		exitCode: 0,
		stdout: '{"ok":true}\n',
		stderr: "note",
		timedOut: false,
	});
	const failed = await runQueueCommand(
		[(await script("echo nope >&2; exit 3")).path],
		options(dir),
	);
	expect(failed).toMatchObject({ exitCode: 3, stderr: "nope" });
});

test("a command that hangs is stopped with everything it started", async () => {
	const { dir, path } = await script(
		`sleep 30 & echo $! > "${"$"}(dirname "$0")/child"; wait`,
	);
	const result = await runQueueCommand([path], options(dir, 1_000));
	expect(result.timedOut).toBe(true);
	const child = Number((await readFile(join(dir, "child"), "utf8")).trim());
	await Bun.sleep(50);
	expect(() => process.kill(child, 0)).toThrow();
});

test("too much output stops the command", async () => {
	const { dir, path } = await script("yes queue | head -c 100000");
	const result = await runQueueCommand([path], options(dir, 2_000, 1_000));
	expect(result.tooLarge).toBe(true);
	expect(result.exitCode).not.toBe(0);
});

test("a command that leaves a process holding its output still finishes", async () => {
	const { dir, path } = await script("echo done; (sleep 2 &) ; exit 0");
	const started = Date.now();
	const result = await runQueueCommand([path], options(dir, 3_000));
	expect(result).toMatchObject({
		exitCode: 0,
		stdout: "done\n",
		timedOut: false,
	});
	expect(Date.now() - started).toBeLessThan(1_500);
});
