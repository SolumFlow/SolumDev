import { afterEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	CHECKS_STATUS_FILE,
	MAX_STATUS_FILE_BYTES,
	readStatusFiles,
	resolveGitDir,
	SESSION_STATUS_FILE,
} from "./read-status-files";

const roots: string[] = [];
afterEach(async () => {
	await Promise.all(
		roots.splice(0).map((root) => rm(root, { recursive: true, force: true })),
	);
});

async function tempDir(): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), "session-status-files-"));
	roots.push(dir);
	return dir;
}

async function put(gitDir: string, file: string, content: string) {
	await mkdir(join(gitDir, "paradev"), { recursive: true });
	await writeFile(join(gitDir, file), content);
}

test("resolveGitDir finds a plain .git directory", async () => {
	const root = await tempDir();
	await mkdir(join(root, ".git"));
	expect(await resolveGitDir(root)).toBe(join(root, ".git"));
});

test("resolveGitDir follows an absolute gitdir pointer", async () => {
	const root = await tempDir();
	const target = join(await tempDir(), "worktrees", "feature");
	await writeFile(join(root, ".git"), `gitdir: ${target}\n`);
	expect(await resolveGitDir(root)).toBe(target);
});

test("resolveGitDir resolves a relative gitdir pointer against the worktree", async () => {
	const root = await tempDir();
	await writeFile(join(root, ".git"), "gitdir: ../main/.git/worktrees/x\n");
	expect(await resolveGitDir(root)).toBe(
		join(root, "..", "main", ".git", "worktrees", "x"),
	);
});

test("resolveGitDir returns null without .git or with an unreadable pointer", async () => {
	const root = await tempDir();
	expect(await resolveGitDir(root)).toBeNull();
	await writeFile(join(root, ".git"), "not a pointer\n");
	expect(await resolveGitDir(root)).toBeNull();
});

test("readStatusFiles leaves both fields out when no file exists", async () => {
	const gitDir = await tempDir();
	expect(await readStatusFiles(gitDir)).toEqual({
		session: undefined,
		checks: undefined,
	});
});

test("readStatusFiles parses valid session and checks files", async () => {
	const gitDir = await tempDir();
	const session = {
		plan: "Postvak-filters",
		phase: { current: 2, total: 4, name: "Regels opslaan" },
		step: "Regels opslaan in de database",
		updatedAt: "2026-12-08T21:00:00Z",
	};
	const checks = {
		checks: [
			{
				name: "e2e",
				state: "queued" as const,
				position: 2,
				since: "2026-12-08T20:54:00Z",
				detail: null,
			},
		],
		updatedAt: "2026-12-08T20:54:00Z",
	};
	await put(gitDir, SESSION_STATUS_FILE, JSON.stringify(session));
	await put(gitDir, CHECKS_STATUS_FILE, JSON.stringify(checks));
	expect(await readStatusFiles(gitDir)).toEqual({
		session: { unreadable: false, value: session },
		checks: { unreadable: false, value: checks },
	});
});

test("readStatusFiles marks invalid JSON, a wrong shape and an oversized file as unreadable", async () => {
	const gitDir = await tempDir();
	await put(gitDir, SESSION_STATUS_FILE, "{ not json");
	await put(
		gitDir,
		CHECKS_STATUS_FILE,
		JSON.stringify({
			checks: [{ name: "e2e", state: "maybe" }],
			updatedAt: "x",
		}),
	);
	expect(await readStatusFiles(gitDir)).toEqual({
		session: { unreadable: true },
		checks: { unreadable: true },
	});

	await put(
		gitDir,
		SESSION_STATUS_FILE,
		JSON.stringify({
			step: "x".repeat(MAX_STATUS_FILE_BYTES),
			updatedAt: "2026-12-08T21:00:00Z",
		}),
	);
	expect((await readStatusFiles(gitDir)).session).toEqual({ unreadable: true });
});

test("readStatusFiles keeps needs and role, and reads a null queue position as absent", async () => {
	const gitDir = await tempDir();
	await put(
		gitDir,
		SESSION_STATUS_FILE,
		JSON.stringify({
			plan: "Postvak-filters",
			needs: "Kies per gebruiker of per team",
			role: "voorman",
			updatedAt: "2026-12-10T21:00:00Z",
		}),
	);
	await put(
		gitDir,
		CHECKS_STATUS_FILE,
		JSON.stringify({
			checks: [{ name: "test:unit", state: "queued", position: null }],
			updatedAt: "2026-12-10T21:00:00Z",
		}),
	);
	const { session, checks } = await readStatusFiles(gitDir);
	expect(session).toEqual({
		unreadable: false,
		value: {
			plan: "Postvak-filters",
			needs: "Kies per gebruiker of per team",
			role: "voorman",
			updatedAt: "2026-12-10T21:00:00Z",
		},
	});
	expect(checks?.unreadable === false && checks.value.checks[0]).toEqual({
		name: "test:unit",
		state: "queued",
		position: undefined,
	});
});
