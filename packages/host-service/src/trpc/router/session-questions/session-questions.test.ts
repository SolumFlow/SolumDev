import { Database } from "bun:sqlite";
import { afterEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import type { HostDb } from "../../../db";
import * as schema from "../../../db/schema";
import { workspaces } from "../../../db/schema";
import { TerminalAgentStore } from "../../../terminal-agents";
import type { HostServiceContext } from "../../../types";
import { readQuestionSets } from "./questions-file";
import { sessionQuestionsRouter } from "./session-questions";

const MIGRATIONS_FOLDER = resolve(import.meta.dir, "../../../../drizzle");

const roots: string[] = [];
afterEach(async () => {
	await Promise.all(
		roots.splice(0).map((root) => rm(root, { recursive: true, force: true })),
	);
});

async function worktree(): Promise<string> {
	const root = await mkdtemp(join(tmpdir(), "session-questions-"));
	roots.push(root);
	await mkdir(join(root, ".git"));
	return root;
}

function setup(worktrees: Record<string, string>) {
	const sqlite = new Database(":memory:");
	const bunDb = drizzle(sqlite, { schema });
	migrate(bunDb, { migrationsFolder: MIGRATIONS_FOLDER });
	const db = bunDb as unknown as HostDb;
	for (const [id, worktreePath] of Object.entries(worktrees)) {
		db.insert(workspaces)
			.values({ id, projectId: null, worktreePath, branch: id, name: id })
			.run();
	}
	const changed: string[] = [];
	const agents = new TerminalAgentStore();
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
			broadcastQuestionsChanged: ({ workspaceId }: { workspaceId: string }) =>
				changed.push(workspaceId),
		},
		terminalAgentStore: agents,
	} as unknown as HostServiceContext;
	return { caller: sessionQuestionsRouter.createCaller(ctx), changed, agents };
}

const questions = [
	{
		header: "Colour",
		question: "Red or blue?",
		options: [{ label: "Red" }, { label: "Blue", recommended: true }],
	},
];

test("stores the questions in the git dir and reports them as open", async () => {
	const root = await worktree();
	const { caller, changed } = setup({ "ws-1": root });

	const asked = await caller.ask({
		workspaceId: "ws-1",
		terminalId: "term-1",
		questions,
	});

	expect(asked.notified).toBe(false);
	expect(changed).toEqual(["ws-1"]);
	const stored = await readQuestionSets(
		join(root, ".git", "paradev", "questions.json"),
	);
	expect(stored?.[0]?.questions[0]?.options[0]?.label).toBe("Blue");
	const { sets } = await caller.list();
	expect(sets.map((set) => [set.id, set.askedBy, set.sessionActive])).toEqual([
		[asked.id, "agent", false],
	]);
});

test("lists a shared git dir once for the workspaces that share it", async () => {
	const root = await worktree();
	const { caller } = setup({ "ws-1": root, "ws-2": root });
	await caller.ask({ workspaceId: "ws-1", terminalId: "t-1", questions });
	await caller.ask({
		workspaceId: "ws-2",
		terminalId: "t-2",
		askedBy: "voorman",
		questions,
	});

	const { sets } = await caller.list();
	expect(sets.map((set) => set.workspaceId)).toEqual(["ws-1", "ws-2"]);
});

test("keeps the questions open when the asking session is gone", async () => {
	const { caller } = setup({ "ws-1": await worktree() });
	const { id } = await caller.ask({
		workspaceId: "ws-1",
		terminalId: "term-gone",
		questions,
	});

	const result = await caller.answer({ id, answers: ["Blue"] });

	expect(result.status).toBe("session-gone");
	expect((await caller.list()).sets.map((set) => set.id)).toEqual([id]);
});

test("an answer never reaches a later agent in the same terminal", async () => {
	const { caller, agents } = setup({ "ws-1": await worktree() });
	const start = (launchId: string, occurredAt: number) =>
		agents.recordEvent({
			terminalId: "term-1",
			workspaceId: "ws-1",
			eventType: "Start",
			agentId: "claude",
			agentSessionId: launchId,
			launchId,
			occurredAt,
		});
	start("first", 1_000);
	const { id } = await caller.ask({
		workspaceId: "ws-1",
		terminalId: "term-1",
		questions,
	});
	expect((await caller.list()).sets[0]?.sessionActive).toBe(true);

	start("second", 2_000);

	expect((await caller.list()).sets[0]?.sessionActive).toBe(false);
	const result = await caller.answer({ id, answers: ["Blue"] });
	expect(result.status).toBe("session-gone");
	expect((await caller.list()).sets.map((set) => set.id)).toEqual([id]);
});

test("rejects a wrong number of answers", async () => {
	const { caller } = setup({ "ws-1": await worktree() });
	const { id } = await caller.ask({
		workspaceId: "ws-1",
		terminalId: "t",
		questions,
	});

	await expect(caller.answer({ id, answers: ["Blue", "Red"] })).rejects.toThrow(
		"Expected 1 answers, got 2",
	);
});

test("cancelled questions leave the list and cannot be answered", async () => {
	const { caller } = setup({ "ws-1": await worktree() });
	const { id } = await caller.ask({
		workspaceId: "ws-1",
		terminalId: "t",
		questions,
	});

	await caller.cancel({ id });

	expect((await caller.list()).sets).toEqual([]);
	await expect(caller.answer({ id, answers: ["Blue"] })).rejects.toThrow(
		"already cancelled",
	);
});

test("rejects an unknown workspace", async () => {
	const { caller } = setup({});
	await expect(
		caller.ask({ workspaceId: "nope", terminalId: "t", questions }),
	).rejects.toThrow("Workspace not found");
});
