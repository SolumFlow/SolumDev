import { Database } from "bun:sqlite";
import { afterEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import type { HostDb } from "../../../db";
import * as schema from "../../../db/schema";
import { projects, workspaces } from "../../../db/schema";
import { TerminalAgentStore } from "../../../terminal-agents";
import type { HostServiceContext } from "../../../types";
import { readActions } from "./actions-file";
import { sessionActionsRouter, storeActionSecret } from "./session-actions";
import type { OpRunner } from "./store-secret-in-1password";

const MIGRATIONS_FOLDER = resolve(import.meta.dir, "../../../../drizzle");

const roots: string[] = [];
afterEach(async () => {
	await Promise.all(
		roots.splice(0).map((root) => rm(root, { recursive: true, force: true })),
	);
});

async function tempDir(): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), "session-actions-"));
	roots.push(dir);
	return dir;
}

/** A main checkout and one linked worktree that points back at it. */
async function project(): Promise<{ main: string; worktree: string }> {
	const main = await tempDir();
	const worktreeGitDir = join(main, ".git", "worktrees", "feature");
	await mkdir(worktreeGitDir, { recursive: true });
	await writeFile(join(worktreeGitDir, "commondir"), "../..\n");
	const worktree = await tempDir();
	await writeFile(join(worktree, ".git"), `gitdir: ${worktreeGitDir}\n`);
	return { main, worktree };
}

function setup(repo: { main: string; worktree: string }) {
	const sqlite = new Database(":memory:");
	const bunDb = drizzle(sqlite, { schema });
	migrate(bunDb, { migrationsFolder: MIGRATIONS_FOLDER });
	const db = bunDb as unknown as HostDb;
	db.insert(projects).values({ id: "p-1", repoPath: repo.main }).run();
	db.insert(workspaces)
		.values({
			id: "ws-1",
			projectId: "p-1",
			worktreePath: repo.worktree,
			branch: "feature",
			name: "feature",
		})
		.run();
	const changed: string[] = [];
	const ctx = {
		isAuthenticated: true,
		db,
		runtime: {
			filesystem: {
				resolveWorkspaceRoot: (workspaceId: string) => {
					const row = db
						.select()
						.from(workspaces)
						.where(eq(workspaces.id, workspaceId))
						.get();
					if (!row) throw new Error(`Workspace not found: ${workspaceId}`);
					return row.worktreePath;
				},
			},
		},
		eventBus: {
			broadcastActionsChanged: ({ workspaceId }: { workspaceId: string }) =>
				changed.push(workspaceId),
		},
		terminalAgentStore: new TerminalAgentStore(),
	} as unknown as HostServiceContext;
	return { caller: sessionActionsRouter.createCaller(ctx), changed, db, ctx };
}

const publish = {
	title: "Publish the client",
	plan: "client-release",
	blocksPhases: [9],
	run: { label: "Run in terminal", command: "echo ok" },
};

test("stores the action in the project's shared git dir and lists it", async () => {
	const repo = await project();
	const { caller, changed } = setup(repo);

	const added = await caller.add({
		workspaceId: "ws-1",
		terminalId: "t-1",
		action: publish,
	});

	expect(added.notified).toBe(false);
	expect(changed).toEqual(["ws-1"]);
	const stored = await readActions(
		join(repo.main, ".git", "paradev", "actions.json"),
	);
	expect(stored?.map((action) => [action.projectId, action.ready])).toEqual([
		["p-1", true],
	]);
	const { actions } = await caller.list({ projectId: "p-1" });
	expect(actions.map((action) => [action.id, action.sessionActive])).toEqual([
		[added.id, false],
	]);
	expect((await caller.list({ projectId: "other" })).actions).toEqual([]);
});

test("an action that waits for a release is not ready until released", async () => {
	const { caller } = setup(await project());
	const { id } = await caller.add({
		workspaceId: "ws-1",
		terminalId: "t-1",
		action: { ...publish, waitsFor: "release" },
	});
	expect((await caller.list()).actions[0]?.ready).toBe(false);

	await caller.ready({ id });

	expect((await caller.list()).actions[0]?.ready).toBe(true);
});

test("done with a gone session closes the action and keeps the reply for pickup", async () => {
	const { caller } = setup(await project());
	const { id } = await caller.add({
		workspaceId: "ws-1",
		terminalId: "t-gone",
		action: publish,
	});

	const result = await caller.complete({
		id,
		note: "Published",
		secretRef: "op://Solumdev/Npm/credential",
	});

	expect(result).toEqual({ status: "done", delivered: false });
	expect((await caller.list()).actions).toEqual([]);
	const answered = (await caller.list({ answered: true })).actions;
	expect(answered.map((action) => [action.note, action.secretRef])).toEqual([
		["Published", "op://Solumdev/Npm/credential"],
	]);
	await expect(caller.complete({ id })).rejects.toThrow("already done");
});

test("a session that closes its own action sends no reply", async () => {
	const { caller } = setup(await project());
	const { id } = await caller.add({
		workspaceId: "ws-1",
		terminalId: "t-1",
		action: publish,
	});

	expect(await caller.cancel({ id, notify: false })).toEqual({
		status: "cancelled",
		delivered: true,
	});
	expect((await caller.list({ answered: true })).actions).toEqual([]);
	expect((await caller.list({ includeClosed: true })).actions).toHaveLength(1);
});

test("the action outlives the workspace that made it", async () => {
	const { caller, db } = setup(await project());
	const { id } = await caller.add({
		workspaceId: "ws-1",
		terminalId: "t-1",
		action: publish,
	});
	db.delete(workspaces).where(eq(workspaces.id, "ws-1")).run();

	expect((await caller.list()).actions.map((action) => action.id)).toEqual([
		id,
	]);
	await caller.recordRun({ id, exitCode: 0 });
	expect((await caller.list()).actions[0]?.runResult?.exitCode).toBe(0);
});

test("a secret reference must be an op:// reference", async () => {
	const { caller } = setup(await project());
	const { id } = await caller.add({
		workspaceId: "ws-1",
		terminalId: "t-1",
		action: publish,
	});
	await expect(
		caller.complete({ id, secretRef: "the-secret-itself" }),
	).rejects.toThrow("op://");
});

const withSecret = {
	title: "Create the mail key",
	secret: { label: "Mail key", item: "Mail provider", field: "credential" },
};
const SECRET = "sk-live-never-in-an-error";

test("a stored secret leaves only its reference on the action", async () => {
	const repo = await project();
	const { caller, ctx } = setup(repo);
	const { id } = await caller.add({
		workspaceId: "ws-1",
		terminalId: "t-1",
		action: withSecret,
	});
	const calls: string[][] = [];
	const runOp: OpRunner = async (args) => {
		calls.push(args);
		return { exitCode: args[1] === "get" ? 1 : 0, stderr: "" };
	};

	const result = await storeActionSecret(
		ctx,
		{ id, value: SECRET },
		async () => runOp,
	);

	expect(result.secretRef).toBe("op://Solumdev/Mail provider/credential");
	const [stored] =
		(await readActions(join(repo.main, ".git", "paradev", "actions.json"))) ??
		[];
	expect(stored?.secretRef).toBe(result.secretRef);
	expect(JSON.stringify(stored)).not.toContain(SECRET);
	expect(JSON.stringify(calls)).not.toContain(SECRET);
});

test("a crash while storing a secret is a client error without the value", async () => {
	const { caller, ctx } = setup(await project());
	const { id } = await caller.add({
		workspaceId: "ws-1",
		terminalId: "t-1",
		action: withSecret,
	});
	const crashing: OpRunner = async () => {
		throw new Error(`spawn failed near ${SECRET}`);
	};

	const failure = storeActionSecret(
		ctx,
		{ id, value: SECRET },
		async () => crashing,
	);

	await expect(failure).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
	await expect(failure).rejects.not.toThrow(SECRET);
});
