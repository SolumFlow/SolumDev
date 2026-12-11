import {
	PLAN_FILE_PATTERN,
	type PlanSourceFile,
	planFolderOf,
} from "./build-plans-from-files";
import { runGit } from "./run-git";

/** Integration branches first: plans move there before they reach main. */
const PREFERRED_BASES = ["dev", "develop"];

/** The remote branch plans are read from, or null when the repo has none. */
export async function resolvePlansRef(
	repoPath: string,
): Promise<string | null> {
	const exists = (ref: string) =>
		runGit(repoPath, [
			"rev-parse",
			"--verify",
			"--quiet",
			`refs/remotes/${ref}`,
		]).then(
			() => true,
			() => false,
		);
	for (const branch of PREFERRED_BASES) {
		if (await exists(`origin/${branch}`)) return `origin/${branch}`;
	}
	const head = await runGit(repoPath, [
		"symbolic-ref",
		"--short",
		"refs/remotes/origin/HEAD",
	]).then(
		(output) => output.toString("utf8").trim(),
		() => null,
	);
	if (head) return head;
	for (const branch of ["main", "master"]) {
		if (await exists(`origin/${branch}`)) return `origin/${branch}`;
	}
	return null;
}

/** Splits `git cat-file --batch` output into the blobs it asked for, in order. */
export function parseCatFileBatch(
	output: Buffer,
	paths: string[],
): PlanSourceFile[] {
	const files: PlanSourceFile[] = [];
	let offset = 0;
	for (const path of paths) {
		const newline = output.indexOf(10, offset);
		if (newline < 0) break;
		const header = output.subarray(offset, newline).toString("utf8");
		offset = newline + 1;
		const size = /^\S+ blob (\d+)$/.exec(header)?.[1];
		if (!size) continue;
		const length = Number(size);
		files.push({
			path,
			content: output.subarray(offset, offset + length).toString("utf8"),
		});
		offset += length + 1;
	}
	return files;
}

export async function resolveCommitSha(
	repoPath: string,
	ref: string,
): Promise<string> {
	return (await runGit(repoPath, ["rev-parse", "--verify", `${ref}^{commit}`]))
		.toString("utf8")
		.trim();
}

/** Every plan and phase file at a commit, in one ls-tree and one cat-file. */
export async function readPlanFilesAtCommit(
	repoPath: string,
	sha: string,
): Promise<PlanSourceFile[]> {
	const listing = (
		await runGit(repoPath, ["ls-tree", "-r", "--name-only", sha, "--", "plans"])
	).toString("utf8");
	const paths = listing
		.split("\n")
		.filter(
			(path) => PLAN_FILE_PATTERN.test(path) && planFolderOf(path) !== null,
		);
	if (paths.length === 0) return [];
	const output = await runGit(
		repoPath,
		["cat-file", "--batch"],
		paths.map((path) => `${sha}:${path}\n`).join(""),
	);
	return parseCatFileBatch(output, paths);
}
