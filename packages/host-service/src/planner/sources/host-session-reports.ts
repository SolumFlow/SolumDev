import { basename } from "node:path";
import { eq } from "drizzle-orm";
import type { HostDb } from "../../db";
import { projects, workspaces } from "../../db/schema";
import { isRecordedAgentLive } from "../../terminal-agents/recorded-agent-start";
import type { TerminalAgentStore } from "../../terminal-agents/store";
import { readAllTerminalProgress } from "../../trpc/router/session-progress/terminal-progress-file";
import { resolveGitDir } from "../../trpc/router/session-status/read-status-files";
import type { SessionReport } from "../decide/live-sessions";

/** The host project whose main clone is the linked project, by its folder name. */
export function hostProjectOf(
	hostDb: HostDb,
	projectId: string,
): { id: string; repoPath: string } | null {
	const rows = hostDb
		.select({ id: projects.id, repoPath: projects.repoPath })
		.from(projects)
		.all();
	const found = rows.find((row) => basename(row.repoPath) === projectId);
	return found ? { id: found.id, repoPath: found.repoPath } : null;
}

/** Each linked project with the host project it is, so the app can match its own project. */
export function hostProjectIdsOf(
	hostDb: HostDb,
	projectIds: readonly string[],
): Record<string, string> {
	const linked: Record<string, string> = {};
	for (const projectId of projectIds) {
		const host = hostProjectOf(hostDb, projectId);
		if (host) linked[projectId] = host.id;
	}
	return linked;
}

/**
 * Every progress report in the workspaces of a linked project. The plan is the reported title
 * and the phase its number; the coordinator matches them to the snapshot. Who started a
 * session is not in a report, so its owner is unknown and it counts as the planner's own.
 */
export async function hostSessionReports(args: {
	hostDb: HostDb;
	store: Pick<TerminalAgentStore, "getChatOrTerminalAgent">;
	projectIds: string[];
}): Promise<SessionReport[]> {
	const reports: SessionReport[] = [];
	for (const projectId of args.projectIds) {
		const project = hostProjectOf(args.hostDb, projectId);
		if (!project) continue;
		const rows = args.hostDb
			.select({ id: workspaces.id, worktreePath: workspaces.worktreePath })
			.from(workspaces)
			.where(eq(workspaces.projectId, project.id))
			.all();
		for (const workspace of rows) {
			const gitDir = await resolveGitDir(workspace.worktreePath);
			if (!gitDir) continue;
			for (const progress of await readAllTerminalProgress(gitDir)) {
				reports.push({
					projectId,
					planId: progress.plan,
					phaseId: progress.phase ? String(progress.phase.current) : null,
					state: progress.state,
					agentAlive: isRecordedAgentLive(args.store, {
						workspaceId: workspace.id,
						terminalId: progress.terminalId,
						agent: progress.agent,
					}),
					owner: "unknown",
					workspaceId: workspace.id,
					terminalId: progress.terminalId,
					launchId: progress.agent?.launchId ?? null,
				});
			}
		}
	}
	return reports;
}
