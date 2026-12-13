import { and, eq, isNull } from "drizzle-orm";
import { workspaces } from "../../../db/schema";
import { liveAgentStart } from "../../../terminal-agents/recorded-agent-start";
import type { HostServiceContext } from "../../../types";
import { resolveGitDir } from "../session-status/read-status-files";
import {
	readAllTerminalProgress,
	sameStart,
	type TerminalProgress,
} from "./terminal-progress-file";

/** Another living session whose own report names the same plan and phase. */
export interface OtherSessionOnPhase {
	workspaceId: string;
	workspaceName: string;
	terminalId: string;
	step: string | null;
	updatedAt: string;
}

export interface ReportOfWorkspace {
	workspaceName: string;
	progress: TerminalProgress;
	/** The agent that runs in the report's terminal now, if any. */
	liveAgent: TerminalProgress["agent"] | undefined;
}

const samePlan = (a: string, b: string) =>
	a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * The reports of other terminals that claim this phase, from an agent that
 * still runs. A report of an agent that ended claims nothing.
 */
export function otherSessionsOnPhase(
	own: { terminalId: string; plan: string; phase: number },
	reports: ReportOfWorkspace[],
): OtherSessionOnPhase[] {
	return reports
		.filter(
			({ progress, liveAgent }) =>
				progress.terminalId !== own.terminalId &&
				progress.plan !== null &&
				samePlan(progress.plan, own.plan) &&
				progress.phase?.current === own.phase &&
				liveAgent !== undefined &&
				progress.agent !== null &&
				sameStart(progress.agent, liveAgent),
		)
		.map(({ workspaceName, progress }) => ({
			workspaceId: progress.workspaceId,
			workspaceName,
			terminalId: progress.terminalId,
			step: progress.step,
			updatedAt: progress.updatedAt,
		}));
}

/** Reads the reports of every open workspace of the reporting workspace's project. */
export async function findOtherSessionsOnPhase(
	ctx: Pick<HostServiceContext, "db" | "terminalAgentStore">,
	own: { workspaceId: string; terminalId: string; plan: string; phase: number },
): Promise<OtherSessionOnPhase[]> {
	const projectId = ctx.db
		.select({ projectId: workspaces.projectId })
		.from(workspaces)
		.where(eq(workspaces.id, own.workspaceId))
		.get()?.projectId;
	if (!projectId) return [];
	const open = ctx.db
		.select({
			name: workspaces.name,
			worktreePath: workspaces.worktreePath,
		})
		.from(workspaces)
		.where(
			and(eq(workspaces.projectId, projectId), isNull(workspaces.archivedAt)),
		)
		.all();
	const reports = await Promise.all(
		open.map(async (workspace) => {
			const gitDir = await resolveGitDir(workspace.worktreePath).catch(
				() => null,
			);
			if (!gitDir) return [];
			const found = await readAllTerminalProgress(gitDir);
			return found.map((progress) => ({
				workspaceName: workspace.name,
				progress,
				liveAgent: liveAgentStart(ctx.terminalAgentStore, progress.terminalId),
			}));
		}),
	);
	return otherSessionsOnPhase(own, reports.flat());
}
