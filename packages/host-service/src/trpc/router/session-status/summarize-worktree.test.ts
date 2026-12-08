import { afterEach, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { simpleGit } from "simple-git";
import { getGitStatusSnapshot } from "../git/utils/git-status";
import { summarizeWorktree } from "./summarize-worktree";

const roots: string[] = [];
afterEach(async () => {
	await Promise.all(
		roots.splice(0).map((root) => rm(root, { recursive: true, force: true })),
	);
});

async function tempDir(): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), "summarize-worktree-"));
	roots.push(dir);
	return dir;
}

test("counts each changed path once and reports commits not pushed", async () => {
	const remote = await tempDir();
	await simpleGit(remote).init(true);
	const repo = await tempDir();
	const git = simpleGit(repo);
	await git.init();
	await git.raw(["config", "user.email", "test@example.com"]);
	await git.raw(["config", "user.name", "test"]);
	await git.raw(["config", "commit.gpgsign", "false"]);
	await git.raw(["symbolic-ref", "HEAD", "refs/heads/main"]);
	for (const name of ["a.txt", "b.txt", "c.txt"]) {
		await writeFile(join(repo, name), "one\n");
	}
	await git.add(".");
	await git.commit("initial");
	await git.addRemote("origin", remote);
	await git.push(["-u", "origin", "main"]);

	await writeFile(join(repo, "a.txt"), "two\n");
	await git.commit("not pushed", ["a.txt"]);
	await writeFile(join(repo, "b.txt"), "staged\n");
	await git.add("b.txt");
	await writeFile(join(repo, "b.txt"), "staged, then changed again\n");
	await writeFile(join(repo, "c.txt"), "unstaged\n");
	await writeFile(join(repo, "new.txt"), "untracked\n");

	const { snapshot } = await getGitStatusSnapshot({ git, worktreePath: repo });
	const summary = summarizeWorktree(snapshot);

	expect(summary.uncommitted).toBe(3);
	expect(summary.unpushed).toBe(1);
	expect(summary.hasUpstream).toBe(true);
	expect(summary.files.map((file) => file.path).sort()).toEqual([
		"b.txt",
		"c.txt",
		"new.txt",
	]);
});

test("lists at most twenty paths while counting all of them", () => {
	const unstaged = Array.from({ length: 25 }, (_, index) => ({
		path: `file-${index}.txt`,
		status: "untracked" as const,
		additions: null,
		deletions: null,
	}));
	const summary = summarizeWorktree({
		staged: [],
		unstaged,
		currentBranch: {
			name: "main",
			isHead: true,
			upstream: null,
			aheadCount: 0,
			behindCount: 0,
			lastCommitHash: "",
			lastCommitDate: "",
		},
	});
	expect(summary.uncommitted).toBe(25);
	expect(summary.files).toHaveLength(20);
	expect(summary.hasUpstream).toBe(false);
});
