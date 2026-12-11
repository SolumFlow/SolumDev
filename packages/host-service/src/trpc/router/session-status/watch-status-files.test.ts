import { afterEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { GitDirectoryWatcher } from "../../../events/git-directory-watcher.ts";
import {
	type StatusFileChange,
	StatusFileWatcher,
	type WatchedWorkspace,
} from "./watch-status-files";

const cleanups: Array<() => unknown> = [];
afterEach(async () => {
	for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

async function worktree() {
	const root = await mkdtemp(join(tmpdir(), "status-files-"));
	cleanups.push(() => rm(root, { recursive: true, force: true }));
	await mkdir(join(root, ".git", "paradev"), { recursive: true });
	await mkdir(join(root, "plans"));
	return root;
}

function setup(workspaces: WatchedWorkspace[]) {
	const directories = new GitDirectoryWatcher(() =>
		resolve(import.meta.dirname, "../../../workers/host-worker.ts"),
	);
	const changes: StatusFileChange[] = [];
	let notify = () => {};
	const ready: Promise<void>[] = [];
	const watcher = new StatusFileWatcher({
		listWorkspaces: () => workspaces,
		resolveGitDir: async (path) => join(path, ".git"),
		watch: (path, onChange, onError) => {
			let attached = () => {};
			ready.push(
				new Promise<void>((done) => {
					attached = done;
				}),
			);
			return directories.watch(
				path,
				(filename) => {
					if (filename === null) attached();
					onChange(filename);
				},
				onError,
			);
		},
		onChange: (change) => {
			changes.push(change);
			notify();
		},
		debounceMs: 150,
	});
	cleanups.push(() => directories.close());
	cleanups.push(() => watcher.close());
	const nextChange = () =>
		new Promise<void>((done) => {
			notify = done;
		});
	const attached = () => Promise.all(ready);
	return { watcher, changes, nextChange, attached };
}

test("many writes to the status file give one change after the writes stop", async () => {
	const root = await worktree();
	const { watcher, changes, nextChange, attached } = setup([
		{ workspaceId: "w1", projectId: "p1", worktreePath: root },
	]);
	watcher.touch("p1");
	await watcher.sync();
	expect(watcher.watchedCount()).toBe(2);
	await attached();
	const changed = nextChange();
	for (let step = 0; step < 10; step++) {
		await writeFile(
			join(root, ".git", "paradev", "session.json"),
			JSON.stringify({ step, updatedAt: "2026-12-11T18:00:00Z" }),
		);
	}
	await changed;
	await new Promise((settle) => setTimeout(settle, 200));
	expect(changes).toEqual([{ projectId: "p1", session: true, plans: false }]);
});

test("a workspace that is gone loses its watches", async () => {
	const root = await worktree();
	const workspaces: WatchedWorkspace[] = [
		{ workspaceId: "w1", projectId: "p1", worktreePath: root },
	];
	const { watcher } = setup(workspaces);
	watcher.touch("p1");
	await watcher.sync();
	expect(watcher.watchedCount()).toBe(2);
	workspaces.length = 0;
	await watcher.sync();
	expect(watcher.watchedCount()).toBe(0);
});

test("the first status file of a workspace, which creates its folder, is reported when the folder is found", async () => {
	const root = await worktree();
	await rm(join(root, ".git", "paradev"), { recursive: true });
	const { watcher, changes, nextChange } = setup([
		{ workspaceId: "w1", projectId: "p1", worktreePath: root },
	]);
	watcher.touch("p1");
	await watcher.sync();
	while (watcher.watchedCount() !== 1) {
		await new Promise((settle) => setTimeout(settle, 10));
	}
	await mkdir(join(root, ".git", "paradev"));
	await writeFile(
		join(root, ".git", "paradev", "session.json"),
		JSON.stringify({ step: "first", updatedAt: "2026-12-11T18:00:00Z" }),
	);
	await new Promise((settle) => setTimeout(settle, 300));
	const changed = nextChange();
	await watcher.sync();
	expect(watcher.watchedCount()).toBe(2);
	await changed;
	expect(changes).toEqual([{ projectId: "p1", session: true, plans: false }]);
});
