import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import {
	mkdir,
	mkdtemp,
	readdir,
	readFile,
	rm,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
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

const producer = (
	body: string,
	imports = "",
) => `import { writeSync } from "node:fs";
${imports}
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
const PRINT = "writeSync(1, JSON.stringify(snapshot));";

interface Version {
	commit: string;
	tree: string;
}

/** Replaces the folder by these files and commits it. */
async function commit(files: Record<string, string>): Promise<Version> {
	await rm(join(repo, "tools"), { recursive: true, force: true });
	for (const [path, source] of Object.entries(files)) {
		await mkdir(dirname(join(repo, path)), { recursive: true });
		await writeFile(join(repo, path), source);
	}
	await git("add", "-A", ".");
	await git("commit", "-q", "--allow-empty", "-m", "producer");
	return {
		commit: await git("rev-parse", "HEAD"),
		tree: await git("rev-parse", "HEAD:tools"),
	};
}

async function trust(found: Version) {
	await writeTrustedProducer(plannerDir, "demo", {
		...found,
		path: PATH,
		trustedAt: new Date().toISOString(),
	});
}

const reader = (
	options: { timeoutMs?: number; minIntervalMs?: number } = {},
	use = commands,
) =>
	new CommandProjectReader({
		plannerDir,
		commands: use,
		repoPathOf: () => repo,
		timeoutMs: options.timeoutMs ?? 10_000,
		minIntervalMs: options.minIntervalMs ?? 0,
	});

const code = (result: Awaited<ReturnType<CommandProjectReader["read"]>>) =>
	result.ok ? null : result.problem.code;

before(async () => {
	root = await mkdtemp(join(tmpdir(), "planner-reader-"));
	repo = join(root, "repo");
	plannerDir = join(root, "planner");
	await run("git", ["init", "-q", "-b", "main", repo]);
	await git("config", "user.email", "test@example.invalid");
	await git("config", "user.name", "test");
});
after(() => rm(root, { recursive: true, force: true }));

test("a trusted folder of three files runs from the planner's own copy, with git told where the project is", async () => {
	const found = await commit({
		[PATH]: producer(
			`snapshot.snapshotId += "|" + where() + "|" + label;\n${PRINT}`,
			'import { where } from "./lib/where.mjs";\nimport { label } from "./lib/label.mjs";',
		),
		"tools/lib/where.mjs": `import { execFileSync } from "node:child_process";
import { basename, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
export const where = () =>
	basename(execFileSync("git", ["rev-parse", "--show-toplevel"], { cwd: here, encoding: "utf8" }).trim());
`,
		"tools/lib/label.mjs": `import { readFileSync } from "node:fs";
export const label = readFileSync(new URL("./label.txt", import.meta.url), "utf8").trim();
`,
		"tools/lib/label.txt": "pinned\n",
	});
	await trust(found);
	process.env.NODE_OPTIONS = "--max-old-space-size=64";
	process.env.DYLD_INSERT_LIBRARIES = "/nowhere.dylib";
	try {
		const result = await reader().read("demo", Date.now());
		assert.equal(result.ok, true, JSON.stringify(result));
		if (!result.ok) return;
		assert.equal(
			result.snapshot.snapshotId,
			"env:ELECTRON_RUN_AS_NODE,GIT_DIR,GIT_WORK_TREE,HOME,PATH|repo|pinned",
		);
	} finally {
		delete process.env.NODE_OPTIONS;
		delete process.env.DYLD_INSERT_LIBRARIES;
	}
	const kept = await readdir(join(plannerDir, "producers"));
	assert.equal(kept.length, 1);
	assert.deepEqual(
		await readdir(join(plannerDir, "producers", kept[0] ?? "")),
		[],
	);
});

test("a later commit does not run until it is trusted, and the working tree never runs", async () => {
	const trusted = await commit({ [PATH]: producer(PRINT) });
	await trust(trusted);
	await commit({ [PATH]: producer('writeSync(1, "changed");') });
	await writeFile(join(repo, PATH), producer('writeSync(1, "dirty");'));
	assert.equal((await reader().read("demo", Date.now())).ok, true);
	await git("checkout", "-q", "--", PATH);
});

test("a change to any file of the folder makes it another version", async () => {
	const first = await commit({
		[PATH]: producer(PRINT, 'import "./lib/side.mjs";'),
		"tools/lib/side.mjs": "export const side = 1;\n",
	});
	const second = await commit({
		[PATH]: producer(PRINT, 'import "./lib/side.mjs";'),
		"tools/lib/side.mjs": "export const side = 2;\n",
	});
	assert.notEqual(first.tree, second.tree);
	await trust({ commit: second.commit, tree: first.tree });
	assert.equal(
		code(await reader().read("demo", Date.now())),
		"untrusted-version",
	);
	await trust(second);
	assert.equal((await reader().read("demo", Date.now())).ok, true);
});

test("an import of a file outside the folder or of a package is refused before anything runs", async () => {
	for (const imported of [
		'"../outside.mjs"',
		'"some-package"',
		'"./lib/missing.mjs"',
	]) {
		await trust(
			await commit({
				[PATH]: producer('writeSync(1, "ran");', `import x from ${imported};`),
				"outside.mjs": "export default 1;\n",
			}),
		);
		assert.equal(
			code(await reader().read("demo", Date.now())),
			"untrusted-version",
			imported,
		);
	}
});

test("a project without trust is untrusted", async () => {
	const other = new CommandProjectReader({
		plannerDir: join(root, "empty"),
		commands,
		repoPathOf: () => repo,
	});
	assert.equal(code(await other.read("demo", Date.now())), "untrusted-version");
});

test("output that is not JSON is refused", async () => {
	await trust(await commit({ [PATH]: producer('writeSync(1, "hello");') }));
	assert.equal(code(await reader().read("demo", Date.now())), "not-json");
});

test("more than eight megabytes of output is cut off", async () => {
	await trust(
		await commit({
			[PATH]: producer(
				'for (let i = 0; i < 9; i += 1) writeSync(1, "x".repeat(1024 * 1024));',
			),
		}),
	);
	assert.equal(
		code(await reader().read("demo", Date.now())),
		"output-too-large",
	);
});

test("a producer that takes too long is stopped", async () => {
	await trust(
		await commit({ [PATH]: producer("setTimeout(() => {}, 10_000);") }),
	);
	const result = await reader({ timeoutMs: 300 }).read("demo", Date.now());
	assert.equal(code(result), "timeout");
});

test("stderr is kept as a size only", async () => {
	await trust(
		await commit({
			[PATH]: producer(
				`process.stderr.write("secret-ish diagnostics"); ${PRINT}`,
			),
		}),
	);
	const counting = reader();
	assert.equal((await counting.read("demo", Date.now())).ok, true);
	assert.deepEqual(counting.lastRun, { exitCode: 0, stderrBytes: 22 });
	const trustFile = await readFile(
		join(plannerDir, "trusted-producers.json"),
		"utf8",
	);
	assert.equal(trustFile.includes("secret-ish"), false);
});

test("within the smallest interval the producer does not run again", async () => {
	await trust(
		await commit({
			[PATH]: producer(
				`snapshot.snapshotId = "run-" + process.hrtime.bigint(); ${PRINT}`,
			),
		}),
	);
	const paced = reader({ minIntervalMs: 60_000 });
	const start = Date.now();
	const id = async (at: number) => {
		const result = await paced.read("demo", at);
		if (!result.ok) throw new Error(result.problem.code);
		return result.snapshot;
	};
	const first = await id(start);
	const soon = await id(start + 1_000);
	assert.equal(soon.snapshotId, first.snapshotId);
	assert.equal(soon.measuredAt, first.measuredAt);
	assert.equal(soon.readAt, start + 1_000);
	const later = await id(start + 61_000);
	assert.notEqual(later.snapshotId, first.snapshotId);
});

test("after a failed run the last good answer stays, with what went wrong", async () => {
	await trust(await commit({ [PATH]: producer(PRINT) }));
	const keeping = reader();
	const start = Date.now();
	const good = await keeping.read("demo", start);
	assert.equal(good.ok, true);
	await trust(await commit({ [PATH]: producer("process.exit(3);") }));
	const after = await keeping.read("demo", start + 1_000);
	assert.equal(after.ok, true, JSON.stringify(after));
	if (!after.ok || !good.ok) return;
	assert.equal(after.snapshot.measuredAt, good.snapshot.measuredAt);
	assert.deepEqual(
		after.snapshot.problems.map(({ code, source, blocks }) => ({
			code,
			source,
			blocks,
		})),
		[
			{
				code: "producer-failed",
				source: "producer",
				blocks: ["start", "resume", "reserve"],
			},
		],
	);
	const fresh = await reader().read("demo", start + 2_000);
	assert.equal(code(fresh), "producer-failed");
});

test("the script reads the checkout of the branch the command names", async () => {
	const found = await commit({
		[PATH]: producer(
			`snapshot.snapshotId = where();\n${PRINT}`,
			'import { where } from "./where.mjs";',
		),
		"tools/where.mjs": `import { execFileSync } from "node:child_process";
import { basename } from "node:path";
export const where = () =>
	basename(execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim());
`,
	});
	await trust(found);
	const named = (checkoutBranch: string) =>
		reader(
			{},
			{ demo: { ...commands.demo, checkoutBranch } as ProducerCommand },
		);
	assert.equal(
		code(await named("work").read("demo", Date.now())),
		"producer-missing",
	);
	await git("worktree", "add", "-q", "-b", "work", join(root, "work-checkout"));
	const result = await named("work").read("demo", Date.now());
	assert.equal(result.ok, true, JSON.stringify(result));
	if (result.ok) assert.equal(result.snapshot.snapshotId, "work-checkout");
});
