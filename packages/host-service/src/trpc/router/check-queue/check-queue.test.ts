import { Database } from "bun:sqlite";
import { afterEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import type { HostDb } from "../../../db";
import * as schema from "../../../db/schema";
import { projects, pullRequests, workspaces } from "../../../db/schema";
import type { HostServiceContext } from "../../../types";
import { checkQueueRouter } from "./check-queue";
import { readCheckQueueConfig } from "./check-queue-config";
import { createBranchLinker } from "./find-pull-request-for-branch";

const MIGRATIONS_FOLDER = resolve(import.meta.dir, "../../../../drizzle");

const roots: string[] = [];
afterEach(async () => {
	await Promise.all(
		roots.splice(0).map((root) => rm(root, { recursive: true, force: true })),
	);
});

const SNAPSHOT = {
	version: 1,
	measuredAt: "2026-12-12T11:00:00Z",
	computers: [
		{
			id: "server-a",
			name: "Server A",
			kind: "linux",
			reachable: true,
			measuredAt: "2026-12-12T11:00:00Z",
			metrics: {
				cpuPercent: 12,
				memoryPercent: 40,
				diskFreeBytes: 10,
				diskTotalBytes: 100,
			},
			lanes: [
				{
					id: "heavy-1",
					name: "heavy",
					running: {
						id: "server-a:100",
						task: "e2e",
						label: "e2e",
						branch: "example/running",
						movable: false,
					},
					waiting: [
						{
							id: "server-a:200",
							task: "test:unit",
							label: "unit",
							branch: "example/known",
							movable: true,
							cancellable: true,
						},
						{
							id: "server-a:300",
							task: "test:unit",
							label: "unit",
							branch: null,
							movable: true,
							cancellable: true,
						},
					],
				},
			],
		},
	],
};

async function setup(withConfig = true, snapshot: unknown = SNAPSHOT) {
	const repo = await mkdtemp(join(tmpdir(), "check-queue-"));
	roots.push(repo);
	await mkdir(join(repo, ".git"));
	await mkdir(join(repo, ".paradev"));
	await mkdir(join(repo, "tools"));
	await writeFile(
		join(repo, "tools", "read.sh"),
		`#!/bin/bash\ncat <<'JSON'\n${JSON.stringify(snapshot)}\nJSON\n`,
		{ mode: 0o755 },
	);
	await writeFile(
		join(repo, "tools", "change.sh"),
		`#!/bin/bash\necho "$@" >> "$(dirname "$0")/calls"\n[ "$1" = "cancel" ] && [ "$3" = "server-a:300" ] && { echo "that check just started" >&2; exit 1; }\nexit 0\n`,
		{ mode: 0o755 },
	);
	if (withConfig) {
		await writeFile(
			join(repo, ".paradev", "check-queue.json"),
			JSON.stringify({
				read: ["./tools/read.sh"],
				move: ["./tools/change.sh", "move"],
				cancel: ["./tools/change.sh", "cancel"],
				log: ["./tools/change.sh", "log"],
				retest: ["./tools/change.sh", "retest"],
			}),
		);
	}
	const sqlite = new Database(":memory:");
	const bunDb = drizzle(sqlite, { schema });
	migrate(bunDb, { migrationsFolder: MIGRATIONS_FOLDER });
	const db = bunDb as unknown as HostDb;
	const projectId = `p-${roots.length}`;
	db.insert(projects)
		.values({
			id: projectId,
			repoPath: repo,
			repoOwner: "owner",
			repoName: "repo",
		})
		.run();
	const ctx = {
		isAuthenticated: true,
		db,
		github: async () => {
			throw new Error("offline");
		},
	} as unknown as HostServiceContext;
	return { repo, db, projectId, caller: checkQueueRouter.createCaller(ctx) };
}

test("a project without the file has no check queue", async () => {
	const { caller, projectId } = await setup(false);
	expect(await caller.status({ projectId })).toEqual({ state: "none" });
	expect(await caller.warnings({ projectId })).toEqual({
		warnings: [],
		checks: null,
	});
});

test("nothing runs before the user allows the commands, and a changed command asks again", async () => {
	const { caller, projectId, repo } = await setup();
	const status = await caller.status({ projectId });
	expect(status.state).toBe("ask");
	await expect(caller.read({ projectId })).rejects.toThrow("not allowed");
	if (status.state !== "ask") throw new Error("expected ask");
	await caller.allow({ projectId, hash: status.hash });
	expect((await caller.status({ projectId })).state).toBe("allowed");

	await writeFile(
		join(repo, ".paradev", "check-queue.json"),
		JSON.stringify({ read: ["./tools/read.sh", "--other"] }),
	);
	expect((await caller.status({ projectId })).state).toBe("ask");
	await expect(caller.allow({ projectId, hash: status.hash })).rejects.toThrow(
		"changed",
	);
});

test("a command that points outside the project is refused", async () => {
	const { repo } = await setup();
	await writeFile(
		join(repo, ".paradev", "check-queue.json"),
		JSON.stringify({ read: ["bash", "../elsewhere.sh"] }),
	);
	expect(await readCheckQueueConfig(repo)).toEqual({
		kind: "invalid",
		reason: '"../elsewhere.sh" lies outside the project',
	});
	await writeFile(
		join(repo, ".paradev", "check-queue.json"),
		JSON.stringify({ read: ["/usr/bin/env", "node"] }),
	);
	expect((await readCheckQueueConfig(repo)).kind).toBe("invalid");
});

test("the read carries the queue and the pull request of each branch the host knows", async () => {
	const { caller, projectId, db } = await setup();
	const status = await caller.status({ projectId });
	if (status.state !== "ask") throw new Error("expected ask");
	await caller.allow({ projectId, hash: status.hash });
	const now = Date.now();
	db.insert(pullRequests)
		.values({
			id: "pr-row",
			projectId,
			repoProvider: "github",
			repoOwner: "owner",
			repoName: "repo",
			prNumber: 42,
			url: "https://github.com/owner/repo/pull/42",
			title: "Known change",
			state: "open",
			headBranch: "example/known",
			headSha: "0123456789",
			createdAt: now,
			updatedAt: now,
		})
		.run();
	db.insert(workspaces)
		.values({
			id: "ws-1",
			projectId,
			name: "Known workspace",
			branch: "example/known",
			worktreePath: "/tmp/known",
			createdAt: now,
			updatedAt: now,
		})
		.run();
	const reading = await caller.read({ projectId });
	expect(reading.error).toBeNull();
	expect(reading.snapshot?.computers[0]?.lanes[0]?.waiting).toHaveLength(2);
	expect(reading.history["server-a"]).toHaveLength(1);
	expect(reading.links["example/known"]).toEqual({
		pullRequest: {
			number: 42,
			title: "Known change",
			url: "https://github.com/owner/repo/pull/42",
			state: "open",
		},
		workspace: { id: "ws-1", name: "Known workspace" },
	});
	expect(reading.links["example/running"]).toEqual({
		pullRequest: null,
		workspace: null,
	});
	expect(await caller.warnings({ projectId })).toEqual({
		warnings: [],
		checks: 3,
	});
});

test("move and cancel take only what the last read offered, and pass a refusal on", async () => {
	const { caller, projectId, repo } = await setup();
	const status = await caller.status({ projectId });
	if (status.state !== "ask") throw new Error("expected ask");
	await caller.allow({ projectId, hash: status.hash });
	await caller.read({ projectId });

	await caller.move({ projectId, entryId: "server-a:200", toFront: true });
	await caller.move({
		projectId,
		entryId: "server-a:200",
		before: "server-a:300",
	});
	await expect(
		caller.move({ projectId, entryId: "server-a:100", toFront: true }),
	).rejects.toThrow("can no longer be moved");
	await expect(
		caller.move({ projectId, entryId: "server-a:999", toFront: true }),
	).rejects.toThrow("can no longer be moved");
	await expect(
		caller.move({ projectId, entryId: "server-a:200" }),
	).rejects.toThrow("either before or toFront");
	await expect(
		caller.cancel({ projectId, entryId: "server-a:300" }),
	).rejects.toThrow("that check just started");
	await expect(
		caller.move({ projectId, entryId: "--to-front" as string, toFront: true }),
	).rejects.toThrow();

	const calls = (await readFile(join(repo, "tools", "calls"), "utf8"))
		.trim()
		.split("\n");
	expect(calls).toEqual([
		"move -- server-a:200 --to-front",
		"move -- server-a:200 --before server-a:300",
		"cancel -- server-a:300",
	]);
});

test("the log command quotes what it passes to the shell", async () => {
	const { caller, projectId, repo } = await setup();
	const status = await caller.status({ projectId });
	if (status.state !== "ask") throw new Error("expected ask");
	await caller.allow({ projectId, hash: status.hash });
	expect(
		await caller.logCommand({ projectId, logId: "server-a:e2e-0101.log" }),
	).toEqual({
		cwd: repo,
		command: "'./tools/change.sh' 'log' '--' 'server-a:e2e-0101.log'",
	});
	await expect(
		caller.logCommand({ projectId, logId: "server-a:../../etc/passwd" }),
	).rejects.toThrow();
});

test("a branch the host does not know is asked of the live GitHub remote once per five minutes", async () => {
	const { db, projectId } = await setup(false);
	let now = 0;
	const asked: string[] = [];
	const linkBranches = createBranchLinker(() => now);
	const lookup = async (owner: string, repo: string, branch: string) => {
		asked.push(`${owner}/${repo}:${branch}`);
		return branch === "example/remote"
			? {
					number: 7,
					title: "Remote change",
					url: "https://github.com/owner/repo/pull/7",
					state: "open",
				}
			: null;
	};
	const link = () =>
		linkBranches({
			db,
			projectId,
			branches: ["refs/heads/example/remote", "example/none"],
			repo: { owner: "moved-owner", name: "renamed-repo" },
			lookup,
		});
	const first = await link();
	expect(first["refs/heads/example/remote"]?.pullRequest?.number).toBe(7);
	expect(first["example/none"]?.pullRequest).toBeNull();
	now += 4 * 60_000;
	await link();
	expect(asked).toEqual([
		"moved-owner/renamed-repo:example/remote",
		"moved-owner/renamed-repo:example/none",
	]);
	now += 2 * 60_000;
	await link();
	expect(asked).toHaveLength(4);

	const failing = await createBranchLinker()({
		db,
		projectId,
		branches: ["example/remote"],
		repo: { owner: "owner", name: "repo" },
		lookup: async () => {
			throw new Error("offline");
		},
	});
	expect(failing["example/remote"]).toEqual({
		pullRequest: null,
		workspace: null,
	});

	const withoutRemote = await createBranchLinker()({
		db,
		projectId,
		branches: ["example/remote"],
		repo: null,
		lookup,
	});
	expect(withoutRemote["example/remote"]?.pullRequest).toBeNull();
	expect(asked).toHaveLength(4);
});

test("a retest runs once per revision and task, and only for a failed check on its own revision or branch head", async () => {
	const failed = {
		task: "test:unit",
		label: "unit",
		branch: "example/known",
		commit: "abc1234def",
		outcome: "failed",
		startedAt: "2026-12-12T10:00:00Z",
		logId: "server-a:unit-1.log",
	};
	const [computer] = SNAPSHOT.computers;
	const { caller, projectId, repo } = await setup(true, {
		...SNAPSHOT,
		computers: [
			{
				...computer,
				recent: [
					failed,
					{ ...failed, outcome: "passed", logId: "server-a:unit-2.log" },
					{ ...failed, logId: "server-a:unit-3.log" },
				],
			},
		],
	});
	const status = await caller.status({ projectId });
	if (status.state !== "ask") throw new Error("expected ask");
	expect(status.canRetest).toBe(true);
	await caller.allow({ projectId, hash: status.hash });

	const [first, second] = await Promise.all(
		["request-0001", "request-0002"].map((requestId) =>
			caller.retest({
				projectId,
				replaces: "server-a:unit-1.log",
				task: "test:unit",
				commit: "abc1234",
				requestId,
			}),
		),
	);
	expect(first?.requestId).toBe(second?.requestId);
	const afterAnotherFailure = await caller.retest({
		projectId,
		replaces: "server-a:unit-3.log",
		task: "test:unit",
		commit: "abc1234def",
		requestId: "request-0005",
	});
	expect(afterAnotherFailure.requestId).toBe("request-0005");
	await expect(
		caller.retest({
			projectId,
			replaces: "server-a:unit-1.log",
			task: "test:unit",
			commit: "abc1234",
			requestId: "--force-it",
		}),
	).rejects.toThrow();
	await expect(
		caller.retest({
			projectId,
			replaces: "server-a:unit-1.log",
			task: "test:unit",
			commit: "fffffff",
			requestId: "request-0003",
		}),
	).rejects.toThrow("neither the tested one nor the head");
	await expect(
		caller.retest({
			projectId,
			replaces: "server-a:unit-2.log",
			task: "test:unit",
			commit: "abc1234",
			requestId: "request-0004",
		}),
	).rejects.toThrow("no longer a failed check");

	const firstId = first?.requestId ?? "";
	const calls = (await readFile(join(repo, "tools", "calls"), "utf8"))
		.trim()
		.split("\n");
	expect(calls).toEqual([
		`retest --task=test:unit --commit=abc1234def --branch=example/known --request=${firstId} --replaces=server-a:unit-1.log`,
		"retest --task=test:unit --commit=abc1234def --branch=example/known --request=request-0005 --replaces=server-a:unit-3.log",
	]);
	expect(
		(await caller.read({ projectId })).retests
			.map((item) => item.requestId)
			.sort(),
	).toEqual([firstId, "request-0005"].sort());
});
