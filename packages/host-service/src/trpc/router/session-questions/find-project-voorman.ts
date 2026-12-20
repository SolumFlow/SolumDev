import { and, eq, isNull } from "drizzle-orm";
import { workspaces } from "../../../db/schema";
import {
	type AgentStart,
	isRecordedAgentLive,
} from "../../../terminal-agents/recorded-agent-start";
import type { HostServiceContext } from "../../../types";
import { readAllTerminalProgress } from "../session-progress/terminal-progress-file";
import { resolveGitDir } from "../session-status/read-status-files";

const VOORMAN_ROLE = "voorman";

export interface ProjectVoorman {
	workspaceId: string;
	terminalId: string;
	agent: AgentStart;
}

/** The running voorman of the project a workspace belongs to; the latest report wins. */
export async function findProjectVoorman(
	ctx: Pick<HostServiceContext, "db" | "terminalAgentStore">,
	workspaceId: string,
): Promise<ProjectVoorman | null> {
	const projectId = ctx.db
		.select({ projectId: workspaces.projectId })
		.from(workspaces)
		.where(eq(workspaces.id, workspaceId))
		.get()?.projectId;
	if (!projectId) return null;
	const roots = ctx.db
		.select({ worktreePath: workspaces.worktreePath })
		.from(workspaces)
		.where(
			and(eq(workspaces.projectId, projectId), isNull(workspaces.archivedAt)),
		)
		.all();
	const gitDirs = new Set(
		await Promise.all(roots.map((root) => resolveGitDir(root.worktreePath))),
	);
	const reports = await Promise.all(
		[...gitDirs].map((gitDir) =>
			gitDir ? readAllTerminalProgress(gitDir) : [],
		),
	);
	const running = reports.flat().flatMap((report) => {
		if (report.role !== VOORMAN_ROLE || !report.agent) return [];
		const target = {
			workspaceId: report.workspaceId,
			terminalId: report.terminalId,
			agent: report.agent,
		};
		return isRecordedAgentLive(ctx.terminalAgentStore, target)
			? [{ target, updatedAt: Date.parse(report.updatedAt) || 0 }]
			: [];
	});
	running.sort((a, b) => b.updatedAt - a.updatedAt);
	return running[0]?.target ?? null;
}
