import { z } from "zod";
import { sendToAgent } from "../../../terminal-agents/send-to-agent";
import { getHostWorkerPool } from "../../../workers/host-worker-pool";
import { gitUnpushedCountTask } from "../../../workers/tasks/git";
import { protectedProcedure, queryProcedure, router } from "../../index";
import { MAX_DIFF_STATS_BATCH, runStatusSnapshot } from "../git/git";
import { readStatusFiles, resolveGitDir } from "./read-status-files";
import { sendSessionMessage } from "./send-session-message";
import { summarizeWorktree } from "./summarize-worktree";

const CONCURRENT_WORKSPACES = 4;
const UNPUSHED_TIMEOUT_MS = 15_000;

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
							const [snapshot, unpushed] = await Promise.all([
								runStatusSnapshot(ctx, {
									workspaceId,
									priority: "background",
								}).catch(() => undefined),
								getHostWorkerPool()
									.run(
										gitUnpushedCountTask,
										{ worktreePath: root },
										{ timeoutMs: UNPUSHED_TIMEOUT_MS },
									)
									.catch(() => null),
							]);
							const worktree = snapshot
								? summarizeWorktree(snapshot, unpushed)
								: undefined;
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

	/** A message from the sessions overview, typed into the agent of a terminal. */
	sendMessage: protectedProcedure
		.input(
			z.object({
				workspaceId: z.string().min(1),
				terminalId: z.string().min(1),
				text: z.string().trim().min(1).max(4000),
			}),
		)
		.mutation(({ ctx, input }) => {
			const binding = ctx.terminalAgentStore.getChatOrTerminalAgent(
				input.terminalId,
			);
			return sendSessionMessage({
				agentRunning: binding !== undefined && binding.endedAt === undefined,
				send: () =>
					sendToAgent({
						terminalId: input.terminalId,
						workspaceId: input.workspaceId,
						text: input.text,
						submit: true,
						db: ctx.db,
						eventBus: ctx.eventBus,
						terminalAgentStore: ctx.terminalAgentStore,
						chatRuntime: () => ctx.runtime.chat?.(),
					}),
			});
		}),
});
