import { afterEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { resolveCommonGitDir } from "./resolve-common-git-dir";

const roots: string[] = [];
afterEach(async () => {
	await Promise.all(
		roots.splice(0).map((root) => rm(root, { recursive: true, force: true })),
	);
});

async function tempDir(): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), "common-git-dir-"));
	roots.push(dir);
	return dir;
}

test("a linked worktree resolves to the main repository's git dir", async () => {
	const main = await tempDir();
	const worktreeGitDir = join(main, ".git", "worktrees", "feature");
	await mkdir(worktreeGitDir, { recursive: true });
	await writeFile(join(worktreeGitDir, "commondir"), "../..\n");
	const worktree = await tempDir();
	await writeFile(join(worktree, ".git"), `gitdir: ${worktreeGitDir}\n`);

	expect(await resolveCommonGitDir(worktree)).toBe(join(main, ".git"));
});

test("a plain checkout resolves to its own git dir", async () => {
	const repo = await tempDir();
	await mkdir(join(repo, ".git"));
	expect(await resolveCommonGitDir(repo)).toBe(join(repo, ".git"));
});

test("a git dir without commondir is its own shared dir", async () => {
	const gitDir = join(await tempDir(), "elsewhere");
	await mkdir(gitDir);
	const worktree = await tempDir();
	await writeFile(join(worktree, ".git"), `gitdir: ${gitDir}\n`);
	expect(await resolveCommonGitDir(worktree)).toBe(gitDir);
});

test("a folder without git gives null", async () => {
	expect(await resolveCommonGitDir(await tempDir())).toBeNull();
});
