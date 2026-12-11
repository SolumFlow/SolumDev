import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { runGit } from "./run-git";

export function phaseFile(n: number, status: string): string {
	return `---\nphase: ${n}\ntitle: "Phase ${n}"\nstatus: ${status}\n---\n\n# Phase ${n}\n`;
}

export function planFile(title: string, status = "in-progress"): string {
	return `---\ntitle: "${title}"\nstatus: ${status}\ncreated: 2026-12-01\n---\n\n# ${title}\n`;
}

/** Temporary repositories for plan reading tests; `cleanup` removes them all. */
export function planRepoFixture() {
	const roots: string[] = [];
	async function tempDir(): Promise<string> {
		const dir = await mkdtemp(join(tmpdir(), "plan-progress-"));
		roots.push(dir);
		return dir;
	}
	async function write(root: string, files: Record<string, string>) {
		for (const [path, content] of Object.entries(files)) {
			await mkdir(dirname(join(root, path)), { recursive: true });
			await writeFile(join(root, path), content);
		}
	}
	/** A clone whose `origin/dev` holds `files`. */
	async function repoWithDev(files: Record<string, string>) {
		const remote = await tempDir();
		await runGit(remote, ["init", "--bare"]);
		const repo = await tempDir();
		const git = (...args: string[]) => runGit(repo, args);
		await git("init");
		await git("config", "user.email", "test@example.com");
		await git("config", "user.name", "test");
		await git("config", "commit.gpgsign", "false");
		await git("symbolic-ref", "HEAD", "refs/heads/dev");
		await write(repo, { "README.md": "repo\n", ...files });
		await git("add", ".");
		await git("commit", "-m", "plans");
		await git("remote", "add", "origin", remote);
		await git("push", "-u", "origin", "dev");
		return { repo, git };
	}
	return {
		tempDir,
		write,
		repoWithDev,
		cleanup: () =>
			Promise.all(
				roots
					.splice(0)
					.map((root) => rm(root, { recursive: true, force: true })),
			),
	};
}
