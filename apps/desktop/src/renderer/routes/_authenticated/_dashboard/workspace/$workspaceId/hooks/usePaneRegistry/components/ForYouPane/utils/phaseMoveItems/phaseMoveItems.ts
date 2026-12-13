import type { SessionRow } from "../../../SessionsPane/utils/deriveSessionRows";
import type {
	ActionInput,
	ModelPhase,
	ModelPlan,
	QuestionSetInput,
} from "../buildForYouModel";
import type { MergeState } from "../mergeState";
import { type PhaseMove, phaseMove } from "../phaseMove";
import type { PullRequestStatus } from "../phaseStatus";
import type { RepairState } from "../repairState";

export interface PhaseMoveItem {
	phase: ModelPhase;
	move: PhaseMove;
	/** The sessions on this phase, open or closed. */
	rows: SessionRow[];
}

interface PullRequestStates {
	stateOf: (pr: PullRequestStatus) => RepairState | null;
	mergeOf: (pr: PullRequestStatus) => MergeState | null;
}

/** Every phase of a plan with what it does now and the sessions that are on it. */
export function phaseMoveItemsOf(
	model: Pick<ModelPlan<ActionInput, QuestionSetInput>, "plan" | "phases">,
	planRows: readonly SessionRow[],
	pullRequests: PullRequestStates | null,
): PhaseMoveItem[] {
	const rowsOfPhase = (n: number) => {
		const workspaceId = model.plan.phases.find((phase) => phase.n === n)
			?.session?.workspaceId;
		return planRows.filter((row) => {
			if (row.workspaceId === workspaceId) return true;
			const activity =
				row.activity && !row.activity.unreadable ? row.activity : null;
			return activity?.phase?.current === n;
		});
	};
	return model.phases.map((phase) => {
		const rows = phase.status.progress === "done" ? [] : rowsOfPhase(phase.n);
		return {
			phase,
			rows,
			move: phaseMove({
				phase,
				working: rows.some((row) => row.agentStatus === "working"),
				hasSession: rows.some((row) => !!row.agentTerminalId),
				repairOf: (pr) => pullRequests?.stateOf(pr) ?? null,
				mergeOf: (pr) => pullRequests?.mergeOf(pr) ?? null,
			}),
		};
	});
}
