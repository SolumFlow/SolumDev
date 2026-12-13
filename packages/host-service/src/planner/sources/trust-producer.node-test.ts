import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { promisify } from "node:util";
import { acceptTrust, proposeTrust } from "./trust-producer.ts";
import {
	type ProducerCommand,
	readTrustedProducer,
} from "./trusted-producers.ts";

const run = promisify(execFile);
const commands: Record<string, ProducerCommand> = {
	demo: { projectId: "demo", path: "tools/snapshot.mjs", args: ["--json"] },
};

let root = "";
let repo = "";
let plannerDir = "";

const git = async (...args: string[]) =>
	(await run("git", args, { cwd: repo })).stdout.trim();

async function commit(files: Record<string, string>): Promise<string> {
	for (const [path, source] of Object.entries(files)) {
		await writeFile(join(repo, path), source);
	}
	await git("add", "-A", ".");
	await git("commit", "-q", "-m", "scripts");
	return git("rev-parse", "HEAD");
}

const propose = (ref?: string) =>
	proposeTrust({
		plannerDir,
		repoPath: repo,
		projectId: "demo",
		commands,
		ref,
	});

before(async () => {
	root = await mkdtemp(join(tmpdir(), "planner-trust-"));
	repo = join(root, "repo");
	plannerDir = join(root, "planner");
	await run("git", ["init", "-q", "-b", "main", repo]);
	await git("config", "user.email", "test@example.invalid");
	await git("config", "user.name", "test");
	await mkdir(join(repo, "tools"));
});
after(() => rm(root, { recursive: true, force: true }));

test("a proposal names the commit, the folder and its files, and writes nothing", async () => {
	const head = await commit({
		"tools/snapshot.mjs": 'import "./part.mjs";\n',
		"tools/part.mjs": "export const part = 1;\n",
	});
	const proposal = await propose();
	if ("refused" in proposal) throw new Error(proposal.refused);
	assert.equal(proposal.commit, head);
	assert.equal(proposal.dir, "tools");
	assert.equal(proposal.tree, await git("rev-parse", "HEAD:tools"));
	assert.deepEqual(
		proposal.files.map((file) => file.path),
		["part.mjs", "snapshot.mjs"],
	);
	assert.equal(proposal.current, null);
	assert.equal(await readTrustedProducer(plannerDir, "demo"), null);
});

test("after yes the planner knows the version, and the next proposal says what changed", async () => {
	const first = await propose();
	if ("refused" in first) throw new Error(first.refused);
	await acceptTrust(plannerDir, first, new Date("2026-12-13T12:00:00Z"));
	assert.deepEqual(await readTrustedProducer(plannerDir, "demo"), {
		commit: first.commit,
		path: "tools/snapshot.mjs",
		tree: first.tree,
		trustedAt: "2026-12-13T12:00:00.000Z",
	});
	assert.deepEqual(await propose(), { refused: "already-trusted" });
	await commit({ "tools/part.mjs": "export const part = 2;\n" });
	const second = await propose();
	if ("refused" in second) throw new Error(second.refused);
	assert.deepEqual(second.changed, ["M\tpart.mjs"]);
});

test("a folder whose script loads code from outside it is not offered", async () => {
	await commit({
		"tools/snapshot.mjs": 'import "../outside.mjs";\n',
		"outside.mjs": "export {};\n",
	});
	assert.deepEqual(await propose(), { refused: "import-outside-folder" });
	assert.deepEqual(await propose("no-such-branch"), {
		refused: "unknown-commit",
	});
});
