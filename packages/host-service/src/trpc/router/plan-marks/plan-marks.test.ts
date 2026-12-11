import { Database } from "bun:sqlite";
import { afterEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import type { HostDb } from "../../../db";
import * as schema from "../../../db/schema";
import { projects } from "../../../db/schema";
import type { HostServiceContext } from "../../../types";
import { planMarksRouter } from "./plan-marks";
import {
	boundPlanMarks,
	MAX_PLAN_MARKS,
	type PlanMark,
	planMarksFilePath,
	readPlanMarks,
} from "./plan-marks-file";

const MIGRATIONS_FOLDER = resolve(import.meta.dir, "../../../../drizzle");

const roots: string[] = [];
afterEach(async () => {
	await Promise.all(
		roots.splice(0).map((root) => rm(root, { recursive: true, force: true })),
	);
});

async function setup() {
	const repo = await mkdtemp(join(tmpdir(), "plan-marks-"));
	roots.push(repo);
	await mkdir(join(repo, ".git"));
	const sqlite = new Database(":memory:");
	const bunDb = drizzle(sqlite, { schema });
	migrate(bunDb, { migrationsFolder: MIGRATIONS_FOLDER });
	const db = bunDb as unknown as HostDb;
	db.insert(projects).values({ id: "p-1", repoPath: repo }).run();
	const changed: string[] = [];
	const ctx = {
		isAuthenticated: true,
		db,
		eventBus: {
			broadcastPlanMarksChanged: ({ projectId }: { projectId: string }) =>
				changed.push(projectId),
		},
	} as unknown as HostServiceContext;
	return {
		caller: planMarksRouter.createCaller(ctx),
		changed,
		path: planMarksFilePath(join(repo, ".git")),
	};
}

test("no file, or a broken one, has no marks", async () => {
	const { caller, path } = await setup();
	expect(await caller.list({ projectId: "p-1" })).toEqual({ marks: [] });
	await mkdir(join(path, ".."), { recursive: true });
	await writeFile(path, "{ not json");
	expect(await readPlanMarks(path)).toEqual([]);
});

test("a mark is set once per plan, kept on disk, and cleared again", async () => {
	const { caller, changed, path } = await setup();
	await caller.set({ projectId: "p-1", plan: "261211-a" });
	await caller.set({ projectId: "p-1", plan: "261211-a" });
	await caller.set({ projectId: "p-1", plan: "261211-b" });

	const listed = await caller.list({ projectId: "p-1" });
	expect(listed.marks.map((mark) => mark.plan).sort()).toEqual([
		"261211-a",
		"261211-b",
	]);
	expect(JSON.parse(await readFile(path, "utf8")).marks).toHaveLength(2);

	await caller.clear({ projectId: "p-1", plan: "261211-a" });
	expect(
		(await caller.list({ projectId: "p-1" })).marks.map((mark) => mark.plan),
	).toEqual(["261211-b"]);
	expect(changed).toEqual(["p-1", "p-1", "p-1", "p-1"]);
});

test("an unknown project is not found", async () => {
	const { caller } = await setup();
	await expect(caller.list({ projectId: "nope" })).rejects.toThrow(
		"Project not found",
	);
});

test("marks stay bounded: newest per plan, at most the cap", () => {
	const marks: PlanMark[] = Array.from(
		{ length: MAX_PLAN_MARKS + 10 },
		(_, index) => ({
			plan: `plan-${index}`,
			mark: "done",
			by: "tim",
			at: index,
		}),
	);
	marks.push({ plan: "plan-0", mark: "done", by: "tim", at: 10_000 });
	const bounded = boundPlanMarks(marks);
	expect(bounded).toHaveLength(MAX_PLAN_MARKS);
	expect(bounded[0]).toEqual({
		plan: "plan-0",
		mark: "done",
		by: "tim",
		at: 10_000,
	});
	expect(bounded.some((mark) => mark.plan === "plan-10")).toBe(false);
});

test("a queued mark is written, read and cleared; it replaces done", async () => {
	const { caller, path } = await setup();
	await caller.set({ projectId: "p-1", plan: "261211-a" });
	await caller.set({ projectId: "p-1", plan: "261211-a", mark: "queued" });
	expect(
		(await caller.list({ projectId: "p-1" })).marks.map((mark) => mark.mark),
	).toEqual(["queued"]);
	expect(JSON.parse(await readFile(path, "utf8")).marks[0].mark).toBe("queued");
	await caller.clear({ projectId: "p-1", plan: "261211-a" });
	expect((await caller.list({ projectId: "p-1" })).marks).toEqual([]);
});

test("a mark of an unknown kind is skipped, the others stay", async () => {
	const { path } = await setup();
	await mkdir(join(path, ".."), { recursive: true });
	await writeFile(
		path,
		JSON.stringify({
			marks: [
				{ plan: "261211-a", mark: "paused", by: "tim", at: 1 },
				{ plan: "261211-b", mark: "done", by: "tim", at: 2 },
			],
		}),
	);
	expect(await readPlanMarks(path)).toEqual([
		{ plan: "261211-b", mark: "done", by: "tim", at: 2 },
	]);
});
