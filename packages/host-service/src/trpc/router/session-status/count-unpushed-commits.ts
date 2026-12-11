import type { SimpleGit } from "simple-git";

/**
 * Commits on HEAD that no remote-tracking branch contains. Unlike the
 * ahead count against the base branch, a pushed branch reads 0. A detached
 * HEAD or a git error gives null, so the caller shows nothing instead of a
 * wrong number.
 */
export async function countUnpushedCommits(
	git: SimpleGit,
): Promise<number | null> {
	try {
		const head = (await git.raw(["rev-parse", "--abbrev-ref", "HEAD"])).trim();
		if (head === "HEAD") return null;
		const output = await git.raw([
			"rev-list",
			"--count",
			"HEAD",
			"--not",
			"--remotes",
		]);
		const count = Number.parseInt(output.trim(), 10);
		return Number.isFinite(count) ? count : null;
	} catch {
		return null;
	}
}
