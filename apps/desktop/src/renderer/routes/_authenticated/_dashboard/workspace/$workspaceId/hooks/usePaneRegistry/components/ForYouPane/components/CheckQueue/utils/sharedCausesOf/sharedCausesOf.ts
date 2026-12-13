import type { PlannerBoardState } from "../../../../hooks/usePlannerBoard";
import { plannerProjectsOf } from "../../../../utils/plannerLists";

export type SharedCauseDiagnosis =
	| "started"
	| "read-only"
	| "emergency-stop"
	| "none";

/** Several red pull requests that fail on the same step with the same error. */
export interface SharedCause {
	id: string;
	/** The pull requests of this project that are still red on it, lowest first. */
	numbers: number[];
	failingStep: string;
	errorSignature: string;
	/** Null while nobody found the cause. */
	cause: string | null;
	openedAt: number;
	diagnosis: SharedCauseDiagnosis;
}

const diagnosisOf = (value: string): SharedCauseDiagnosis =>
	value === "started" || value === "read-only" || value === "emergency-stop"
		? value
		: "none";

/**
 * The open incidents of the planner that hold two or more red pull requests of
 * the pane's project, which the planner knows under its own name. A simulation
 * has example incidents only, so it gives none.
 */
export function sharedCausesOf(
	board: PlannerBoardState,
	projectId: string | null,
	red: ReadonlySet<number>,
): SharedCause[] {
	if (board.kind !== "ready" || board.data.simulation || !projectId) return [];
	const projects = plannerProjectsOf(board.data, projectId);
	return board.data.incidents.flatMap((incident) => {
		if (incident.state !== "open" || !projects.has(incident.projectId))
			return [];
		const numbers = incident.numbers
			.filter((number) => red.has(number))
			.sort((a, b) => a - b);
		if (numbers.length < 2) return [];
		return [
			{
				id: incident.id,
				numbers,
				failingStep: incident.failingStep,
				errorSignature: incident.data.errorSignature,
				cause: incident.cause === "unknown" ? null : incident.cause,
				openedAt: incident.openedAt,
				diagnosis: diagnosisOf(incident.diagnosis),
			},
		];
	});
}
