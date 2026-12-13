import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { promisify } from "node:util";
import { CommandProjectReader } from "./command-project-reader.ts";
import {
	type ProducerCommand,
	writeTrustedProducer,
} from "./trusted-producers.ts";

const run = promisify(execFile);
const PATH = "tools/planning-snapshot.mjs";
const commands: Record<string, ProducerCommand> = {
	demo: { projectId: "demo", path: PATH, args: ["--json"] },
};

let root = "";
let repo = "";
let plannerDir = "";

const git = async (...args: string[]) =>
	(await run("git", args, { cwd: repo })).stdout.trim();

const producer = (body: string) => `import { writeSync } from "node:fs";
const snapshot = {
	version: 1,
	projectId: "demo",
	snapshotId: "env:" + Object.keys(process.env).filter((key) => key !== "__CF_USER_TEXT_ENCODING").sort().join(","),
	measuredAt: new Date().toISOString(),
	baseSha: null,
	sources: { plan: "ok" },
	plans: [],
	legacy: null,
};
${body}
`;

async function commit(
	source: string,
): Promise<{ commit: string; blob: string }> {
	await writeFile(join(repo, PATH), source);
	await git("add", PATH);
	await git("commit", "-q", "--allow-empty", "-m", "producer");
	return {
		commit: await git("rev-parse", "HEAD"),
		blob: await git("rev-parse", `HEAD:${PATH}`),
	};
}

async function trust(found: { commit: string; blob: string }) {
	await writeTrustedProducer(plannerDir, "demo", {
		...found,
		path: PATH,
		trustedAt: new Date().toISOString(),
	});
}

const reader = (timeoutMs = 10_000) =>
	new CommandProjectReader({
		plannerDir,
		commands,
		repoPathOf: () => repo,
		timeoutMs,
	});

before(async () => {
	root = await mkdtemp(join(tmpdir(), "planner-reader-"));
	repo = join(root, "repo");
	plannerDir = join(root, "planner");
	await run("git", ["init", "-q", repo]);
	await git("config", "user.email", "test@example.invalid");
	await git("config", "user.name", "test");
	await run("mkdir", ["-p", join(repo, "tools")]);
});
after(() => rm(root, { recursive: true, force: true }));

test("a trusted blob runs from the planner's own copy with only HOME and PATH", async () => {
	const found = await commit(
		producer("writeSync(1, JSON.stringify(snapshot));"),
	);
	await trust(found);
	process.env.NODE_OPTIONS = "--max-old-space-size=64";
	process.env.DYLD_INSERT_LIBRARIES = "/nowhere.dylib";
	try {
		const result = await reader().read("demo", Date.now());
		assert.equal(result.ok, true, JSON.stringify(result));
		if (!result.ok) return;
		assert.equal(result.snapshot.snapshotId, "env:HOME,PATH");
	} finally {
		delete process.env.NODE_OPTIONS;
		delete process.env.DYLD_INSERT_LIBRARIES;
	}
	const copyDir = join(plannerDir, "producers");
	assert.equal((await stat(copyDir)).isDirectory(), true);
});

test("a later commit does not run until it is trusted, and the working tree never runs", async () => {
	const trusted = await commit(
		producer("writeSync(1, JSON.stringify(snapshot));"),
	);
	await trust(trusted);
	await commit(producer('writeSync(1, "changed");'));
	await writeFile(join(repo, PATH), producer('writeSync(1, "dirty");'));
	const result = await reader().read("demo", Date.now());
	assert.equal(result.ok, true);
	await trust({ commit: await git("rev-parse", "HEAD"), blob: trusted.blob });
	const mismatch = await reader().read("demo", Date.now());
	assert.equal(mismatch.ok ? null : mismatch.problem.code, "untrusted-version");
	await git("checkout", "-q", "--", PATH);
});

test("an import outside node: is refused before anything runs", async () => {
	const found = await commit(
		`import x from "./helper.mjs";\n${producer("writeSync(1, JSON.stringify(snapshot));")}`,
	);
	await trust(found);
	const result = await reader().read("demo", Date.now());
	assert.equal(result.ok ? null : result.problem.code, "untrusted-version");
});

test("a project without trust is untrusted", async () => {
	const other = new CommandProjectReader({
		plannerDir: join(root, "empty"),
		commands,
		repoPathOf: () => repo,
	});
	const result = await other.read("demo", Date.now());
	assert.equal(result.ok ? null : result.problem.code, "untrusted-version");
});

test("output that is not JSON is refused", async () => {
	await trust(await commit(producer('writeSync(1, "hello");')));
	const result = await reader().read("demo", Date.now());
	assert.equal(result.ok ? null : result.problem.code, "not-json");
});

test("more than one megabyte of output is cut off", async () => {
	await trust(
		await commit(producer('writeSync(1, "x".repeat(2 * 1024 * 1024));')),
	);
	const result = await reader().read("demo", Date.now());
	assert.equal(result.ok ? null : result.problem.code, "output-too-large");
});

test("a producer that takes too long is stopped", async () => {
	await trust(await commit(producer("setTimeout(() => {}, 10_000);")));
	const slow = reader(300);
	const result = await slow.read("demo", Date.now());
	assert.equal(result.ok ? null : result.problem.code, "timeout");
});

test("stderr is kept as a size only", async () => {
	await trust(
		await commit(
			producer(
				'process.stderr.write("secret-ish diagnostics"); writeSync(1, JSON.stringify(snapshot));',
			),
		),
	);
	const counting = reader();
	const result = await counting.read("demo", Date.now());
	assert.equal(result.ok, true);
	assert.deepEqual(counting.lastRun, { exitCode: 0, stderrBytes: 22 });
	const trustFile = await readFile(
		join(plannerDir, "trusted-producers.json"),
		"utf8",
	);
	assert.equal(trustFile.includes("secret-ish"), false);
});
