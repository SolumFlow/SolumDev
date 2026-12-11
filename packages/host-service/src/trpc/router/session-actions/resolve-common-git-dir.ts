import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { resolveGitDir } from "../session-status/read-status-files";

/**
 * The git dir that every worktree of a repository shares, found without
 * spawning git. A linked worktree's git dir holds a `commondir` file that
 * points at it; a plain checkout's git dir is the shared dir itself.
 */
export async function resolveCommonGitDir(
	worktreeRoot: string,
): Promise<string | null> {
	const gitDir = await resolveGitDir(worktreeRoot);
	if (!gitDir) return null;
	const pointer = await readFile(join(gitDir, "commondir"), "utf8").catch(
		() => null,
	);
	const target = pointer?.trim();
	return target ? resolve(gitDir, target) : gitDir;
}
