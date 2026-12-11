import { afterEach, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type SimpleGit, simpleGit } from "simple-git";
import { countUnpushedCommits } from "./count-unpushed-commits";

const roots: string[] = [];
afterEach(async () => {
	await Promise.all(
		roots.splice(0).map((root) => rm(root, { recursive: true, force: true })),
	);
});

async function tempDir(): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), "count-unpushed-"));
	roots.push(dir);
	return dir;
}

async function repoWithCommits(count: number): Promise<SimpleGit> {
	const repo = await tempDir();
	const git = simpleGit(repo);
	await git.init();
	await git.raw(["config", "user.email", "test@example.com"]);
	await git.raw(["config", "user.name", "test"]);
	await git.raw(["config", "commit.gpgsign", "false"]);
	await git.raw(["symbolic-ref", "HEAD", "refs/heads/main"]);
	for (let index = 0; index < count; index++) {
		await writeFile(join(repo, "file.txt"), `${index}\n`);
		await git.add(".");
		await git.commit(`commit ${index}`);
	}
	return git;
}

async function addRemote(git: SimpleGit): Promise<void> {
	const remote = await tempDir();
	await simpleGit(remote).init(true);
	await git.addRemote("origin", remote);
}

test("a pushed branch ahead of its base branch counts 0", async () => {
	const git = await repoWithCommits(1);
	await addRemote(git);
	await git.push(["-u", "origin", "main"]);
	await git.checkoutLocalBranch("feature");
	await writeFile(join(await git.revparse(["--show-toplevel"]), "f.txt"), "x");
	await git.add(".");
	await git.commit("feature work");
	await git.push(["-u", "origin", "feature"]);

	expect(await countUnpushedCommits(git)).toBe(0);
});

test("one local commit after a push counts 1", async () => {
	const git = await repoWithCommits(1);
	await addRemote(git);
	await git.push(["-u", "origin", "main"]);
	await writeFile(join(await git.revparse(["--show-toplevel"]), "f.txt"), "x");
	await git.add(".");
	await git.commit("local only");

	expect(await countUnpushedCommits(git)).toBe(1);
});

test("without a remote every commit counts", async () => {
	const git = await repoWithCommits(3);
	expect(await countUnpushedCommits(git)).toBe(3);
});

test("a detached HEAD gives null", async () => {
	const git = await repoWithCommits(2);
	await git.raw(["checkout", "--detach", "HEAD"]);
	expect(await countUnpushedCommits(git)).toBeNull();
});
