import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { type PlanSourceFile, planFolderOf } from "./build-plans-from-files";
import { runGit } from "./run-git";

const MAX_PLAN_FILE_BYTES = 256 * 1024;

function pathsFromStatusZ(output: string): string[] {
	return output
		.split("\0")
		.filter(Boolean)
		.map((entry) => (/^[ MADRCU?!]{2} /.test(entry) ? entry.slice(3) : entry));
}

/** Plan folders this worktree changed against `baseRef`, committed or not. */
export async function changedPlanFolders(
	worktreePath: string,
	baseRef: string | null,
): Promise<Set<string>> {
	const paths: string[] = [];
	const status = await runGit(worktreePath, [
		"status",
		"--porcelain=v1",
		"-z",
		"-uall",
		"--",
		"plans",
	]).catch(() => null);
	if (status) paths.push(...pathsFromStatusZ(status.toString("utf8")));
	if (baseRef) {
		const diff = await runGit(worktreePath, [
			"diff",
			"--name-only",
			"-z",
			`${baseRef}...HEAD`,
			"--",
			"plans",
		]).catch(() => null);
		if (diff) paths.push(...diff.toString("utf8").split("\0").filter(Boolean));
	}
	const folders = new Set<string>();
	for (const path of paths) {
		const folder = planFolderOf(path);
		if (folder) folders.add(folder);
	}
	return folders;
}

async function readFolder(
	worktreePath: string,
	relativeFolder: string,
): Promise<PlanSourceFile[]> {
	const names = await readdir(join(worktreePath, relativeFolder)).catch(
		() => [] as string[],
	);
	const files: PlanSourceFile[] = [];
	for (const name of names) {
		if (name !== "plan.md" && !/^phase-.+\.md$/.test(name)) continue;
		const path = `${relativeFolder}/${name}`;
		const content = await readFile(join(worktreePath, path), "utf8").catch(
			() => null,
		);
		if (content !== null && content.length <= MAX_PLAN_FILE_BYTES) {
			files.push({ path, content });
		}
	}
	return files;
}

/**
 * The plan files of the given folders as they are on disk, plus every plan
 * under `plans/local/`, which git does not track.
 */
export async function readPlanFilesFromWorktree(
	worktreePath: string,
	folders: Iterable<string>,
): Promise<PlanSourceFile[]> {
	const local = await readdir(join(worktreePath, "plans", "local"), {
		withFileTypes: true,
	}).catch(() => []);
	const relativeFolders = [
		...[...folders].map((folder) => `plans/${folder}`),
		...local
			.filter((entry) => entry.isDirectory())
			.map((entry) => `plans/local/${entry.name}`),
	];
	const files: PlanSourceFile[] = [];
	for (const folder of relativeFolders) {
		files.push(...(await readFolder(worktreePath, folder)));
	}
	return files;
}
