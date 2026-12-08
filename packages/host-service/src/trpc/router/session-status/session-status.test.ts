import { afterEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { simpleGit } from "simple-git";
import type { HostServiceContext } from "../../../types";
import { SESSION_STATUS_FILE } from "./read-status-files";
import { sessionStatusRouter } from "./session-status";

const roots: string[] = [];
afterEach(async () => {
	await Promise.all(
		roots.splice(0).map((root) => rm(root, { recursive: true, force: true })),
	);
});

function callerFor(worktrees: Record<string, string>) {
	return sessionStatusRouter.createCaller({
		isAuthenticated: true,
		runtime: {
			filesystem: {
				resolveWorkspaceRoot: (workspaceId: string) => {
					const root = worktrees[workspaceId];
					if (!root) throw new Error(`Workspace not found: ${workspaceId}`);
					return root;
				},
			},
		},
		db: {
			query: {
				workspaces: { findFirst: () => ({ sync: () => undefined }) },
			},
		},
		credentials: {
			getCredentials: async () => ({ env: {} }),
			getToken: async () => null,
		},
		eventBus: { broadcastGitChanged: () => {} },
	} as unknown as HostServiceContext);
}

test("returns the session file per workspace and leaves out unknown workspaces", async () => {
	const repo = await mkdtemp(join(tmpdir(), "session-status-router-"));
	roots.push(repo);
	const git = simpleGit(repo);
	await git.init();
	const session = {
		step: "Tests schrijven",
		updatedAt: "2026-12-08T21:00:00Z",
	};
	await mkdir(join(repo, ".git", "paradev"), { recursive: true });
	await writeFile(
		join(repo, ".git", SESSION_STATUS_FILE),
		JSON.stringify(session),
	);

	const result = await callerFor({ "ws-known": repo }).getAll({
		workspaceIds: ["ws-unknown", "ws-known", "ws-known"],
	});

	expect(result.workspaces.map((row) => row.workspaceId)).toEqual(["ws-known"]);
	expect(result.workspaces[0]?.session).toEqual({
		unreadable: false,
		value: session,
	});
	expect(result.workspaces[0]?.checks).toBeUndefined();
});
