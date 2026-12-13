import type { Provenance } from "../contract/planning-snapshot-schema";

export interface SessionReport {
	projectId: string;
	planId: string | null;
	phaseId: string | null;
	state: string | null;
	/** Null: the source cannot tell, which counts as alive so a limit is never undercounted. */
	agentAlive: boolean | null;
	owner: Provenance;
	workspaceId?: string | null;
	terminalId?: string | null;
	launchId?: string | null;
	agentSessionId?: string | null;
}

export interface LiveSession extends SessionReport {
	planId: string;
}

/**
 * Alive means all three: a progress report for this plan, an agent start that still runs,
 * and a state that is not done.
 */
export function liveSessions(reports: SessionReport[]): LiveSession[] {
	return reports.filter(
		(report): report is LiveSession =>
			report.planId !== null &&
			report.agentAlive !== false &&
			report.state !== "done",
	);
}

export const planKeyOf = (projectId: string, planId: string) =>
	`${projectId}/${planId}`;
export const phaseKeyOf = (
	projectId: string,
	planId: string,
	phaseId: string,
) => `${projectId}/${planId}/${phaseId}`;

/** Live phases per plan, counted once per phase; a session without a phase counts on its own. */
export function countLivePerPlan(sessions: LiveSession[]): Map<string, number> {
	const seen = new Map<string, Set<string>>();
	sessions.forEach((session, index) => {
		const plan = planKeyOf(session.projectId, session.planId);
		const set = seen.get(plan) ?? new Set<string>();
		set.add(session.phaseId ?? `#${index}`);
		seen.set(plan, set);
	});
	return new Map([...seen].map(([plan, set]) => [plan, set.size]));
}

/** Manual sessions own their phase and count for overlap, but never fill the planner's own places. */
export function countsAsOwn(owner: Provenance): boolean {
	return owner !== "manual";
}
