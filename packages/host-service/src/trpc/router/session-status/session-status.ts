import { z } from "zod";
import { queryProcedure, router } from "../../index";
import { MAX_DIFF_STATS_BATCH, runStatusSnapshot } from "../git/git";
import { readStatusFiles, resolveGitDir } from "./read-status-files";
import { summarizeWorktree } from "./summarize-worktree";

const CONCURRENT_WORKSPACES = 4;

export const sessionStatusRouter = router({
	// One request for the sessions overview. A workspace that fails is left
	// out; a status file that cannot be read is reported, never thrown.
	getAll: queryProcedure
		.meta({ timeoutMs: 60_000 })
		.input(
			z.object({ workspaceIds: z.array(z.string()).max(MAX_DIFF_STATS_BATCH) }),
		)
		.query(async ({ ctx, input }) => {
			const ids = [...new Set(input.workspaceIds)];
			const queue = [...ids];
			const found = new Map<
				string,
				Awaited<ReturnType<typeof readStatusFiles>> & {
					worktree?: ReturnType<typeof summarizeWorktree>;
				}
			>();
			const workers = Array.from(
				{ length: Math.min(CONCURRENT_WORKSPACES, queue.length) },
				async () => {
					for (
						let workspaceId = queue.shift();
						workspaceId !== undefined;
						workspaceId = queue.shift()
					) {
						try {
							const root =
								ctx.runtime.filesystem.resolveWorkspaceRoot(workspaceId);
							const gitDir = await resolveGitDir(root);
							const files = gitDir ? await readStatusFiles(gitDir) : {};
							const worktree = await runStatusSnapshot(ctx, {
								workspaceId,
								priority: "background",
							}).then(summarizeWorktree, () => undefined);
							found.set(workspaceId, { ...files, worktree });
						} catch {
							// Unknown workspace or missing worktree: omit the row.
						}
					}
				},
			);
			await Promise.all(workers);
			return {
				workspaces: ids.flatMap((workspaceId) => {
					const status = found.get(workspaceId);
					return status ? [{ workspaceId, ...status }] : [];
				}),
			};
		}),
});
