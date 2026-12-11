import type { FileStatus } from "../git/types";
import type { GitStatusSnapshot } from "../git/utils/git-status";

export const MAX_LISTED_WORKTREE_FILES = 20;

export interface WorktreeSummary {
	uncommitted: number;
	/** Commits on no remote; null when that could not be counted. */
	unpushed: number | null;
	hasUpstream: boolean;
	files: { path: string; status: FileStatus }[];
}

/** Staged and unstaged (untracked included) count once per path. */
export function summarizeWorktree(
	snapshot: Pick<GitStatusSnapshot, "staged" | "unstaged" | "currentBranch">,
	unpushed: number | null,
): WorktreeSummary {
	const byPath = new Map<string, FileStatus>();
	for (const file of snapshot.staged) byPath.set(file.path, file.status);
	for (const file of snapshot.unstaged) {
		if (!byPath.has(file.path)) byPath.set(file.path, file.status);
	}
	return {
		uncommitted: byPath.size,
		unpushed,
		hasUpstream: snapshot.currentBranch.upstream !== null,
		files: [...byPath]
			.slice(0, MAX_LISTED_WORKTREE_FILES)
			.map(([path, status]) => ({ path, status })),
	};
}
