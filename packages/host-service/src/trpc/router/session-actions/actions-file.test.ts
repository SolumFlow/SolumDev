import { afterEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	type Action,
	actionInputSchema,
	actionsFilePath,
	CLOSED_ACTION_RETENTION_MS,
	readActions,
	updateActions,
} from "./actions-file";

const roots: string[] = [];
afterEach(async () => {
	await Promise.all(
		roots.splice(0).map((root) => rm(root, { recursive: true, force: true })),
	);
});

async function filePath(): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), "actions-file-"));
	roots.push(dir);
	return actionsFilePath(dir);
}

function action(id: string, extra: Partial<Action> = {}): Action {
	return {
		id,
		projectId: "p-1",
		workspaceId: "ws-1",
		terminalId: "t-1",
		createdAt: 1_000,
		createdBy: "agent",
		status: "open",
		ready: true,
		title: `Action ${id}`,
		...extra,
	};
}

const add = (path: string, next: Action) =>
	updateActions(path, async (actions) => ({
		actions: [...actions, next],
		result: undefined,
	}));

test("accepts the agreed action shape and rejects a plain http link", () => {
	const input = {
		title: "Publish the client",
		why: "Customers still get timeouts.",
		steps: ["Press Run in terminal"],
		minutes: 5,
		plan: "some-plan",
		blocksPhases: [9],
		waitsFor: "release",
		due: null,
		source: { label: "Task", url: "https://example.com/task" },
		run: { label: "Run in terminal", command: "echo ok" },
		secret: null,
	};
	expect(actionInputSchema.safeParse(input).success).toBe(true);
	expect(
		actionInputSchema.safeParse({
			...input,
			source: { label: "Task", url: "http://example.com" },
		}).success,
	).toBe(false);
	expect(
		actionInputSchema.safeParse({ ...input, title: "x".repeat(121) }).success,
	).toBe(false);
});

test("two updates at the same time both land", async () => {
	const path = await filePath();
	await Promise.all([add(path, action("a")), add(path, action("b"))]);
	expect((await readActions(path))?.map((item) => item.id).sort()).toEqual([
		"a",
		"b",
	]);
});

test("closed actions leave after seven days, open ones stay", async () => {
	const path = await filePath();
	const now = 10 * CLOSED_ACTION_RETENTION_MS;
	await updateActions(
		path,
		async () => ({
			actions: [
				action("old", {
					status: "done",
					closedAt: now - CLOSED_ACTION_RETENTION_MS - 1,
				}),
				action("recent", { status: "done", closedAt: now - 1_000 }),
				action("open", { createdAt: 0 }),
			],
			result: undefined,
		}),
		{ now: () => now },
	);
	expect((await readActions(path))?.map((item) => item.id)).toEqual([
		"recent",
		"open",
	]);
});

test("a lock left behind by a crashed writer is taken over", async () => {
	const path = await filePath();
	await mkdir(join(path, ".."), { recursive: true });
	await writeFile(`${path}.lock`, "");
	const old = new Date(Date.now() - 60_000);
	await utimes(`${path}.lock`, old, old);

	await add(path, action("a"));

	expect((await readActions(path))?.length).toBe(1);
	expect(await stat(`${path}.lock`).catch(() => null)).toBeNull();
});

test("a fresh lock held by another writer makes the update wait and then fail", async () => {
	const path = await filePath();
	await mkdir(join(path, ".."), { recursive: true });
	await writeFile(`${path}.lock`, "");

	await expect(
		updateActions(path, async (actions) => ({ actions, result: undefined }), {
			lock: { retryMs: 5, timeoutMs: 30, staleMs: 60_000 },
		}),
	).rejects.toThrow("locked");
});

test("a file that cannot be read is kept aside, not overwritten", async () => {
	const path = await filePath();
	await mkdir(join(path, ".."), { recursive: true });
	await writeFile(path, "{ not json");
	expect(await readActions(path)).toBeNull();

	await add(path, action("a"));

	expect((await readActions(path))?.map((item) => item.id)).toEqual(["a"]);
	expect((await stat(`${path}.broken`)).isFile()).toBe(true);
});
