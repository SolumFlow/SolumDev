import type { ModelPhase } from "../buildForYouModel";
import type { MergeState } from "../mergeState";
import type { PullRequestStatus } from "../phaseStatus";
import type { RepairState } from "../repairState";

/** What a phase does now, in the order the plan view lists them. */
export type PhaseMoveKind =
	| "you"
	| "failed"
	| "repaired"
	| "repairing"
	| "working"
	| "check-running"
	| "check-queued"
	| "ready-to-merge"
	| "waits-for-merge"
	| "unchecked-pr"
	| "in-dev"
	| "quiet"
	| "not-started"
	| "done";

const RANK: Record<PhaseMoveKind, number> = {
	you: 0,
	failed: 1,
	repaired: 1,
	repairing: 2,
	working: 2,
	"check-running": 3,
	"check-queued": 4,
	"ready-to-merge": 5,
	"waits-for-merge": 5,
	"unchecked-pr": 6,
	"in-dev": 7,
	quiet: 8,
	"not-started": 9,
	done: 10,
};

export type PhaseMoveTone =
	| "you"
	| "bad"
	| "busy"
	| "info"
	| "paused"
	| "ok"
	| "mute";

export const PHASE_MOVE_TONE: Record<PhaseMoveKind, PhaseMoveTone> = {
	you: "you",
	failed: "bad",
	repaired: "info",
	repairing: "busy",
	working: "busy",
	"check-running": "info",
	"check-queued": "info",
	"ready-to-merge": "paused",
	"waits-for-merge": "paused",
	"unchecked-pr": "paused",
	"in-dev": "ok",
	quiet: "mute",
	"not-started": "mute",
	done: "ok",
};

export interface PhaseMove {
	kind: PhaseMoveKind;
	/** The PR the phase's state is about, if any. */
	pr: PullRequestStatus | null;
}

export interface PhaseMoveInput {
	phase: ModelPhase;
	/** An agent of a session on this phase works right now. */
	working: boolean;
	/** A session on this phase is still open. */
	hasSession: boolean;
	repairOf: (pr: PullRequestStatus) => RepairState | null;
	mergeOf: (pr: PullRequestStatus) => MergeState | null;
}

const OPEN_STAGES = new Set([
	"open",
	"draft",
	"merge-queue",
	"changes-requested",
	"unknown",
]);

/** The one state a phase row shows, from its status, its PR and its sessions. */
export function phaseMove({
	phase,
	working,
	hasSession,
	repairOf,
	mergeOf,
}: PhaseMoveInput): PhaseMove {
	const { status } = phase;
	if (status.progress === "done" || status.progress === "cancelled") {
		return { kind: "done", pr: null };
	}
	const prs = status.signals.flatMap((signal) =>
		signal.kind === "pull-request" && OPEN_STAGES.has(signal.pr.stage)
			? [signal.pr]
			: [],
	);
	const pr =
		prs.find(
			(item) => item.checks === "failed" || item.stage === "changes-requested",
		) ??
		prs[0] ??
		null;
	if (phase.state === "you" || status.next.owner === "you") {
		return { kind: "you", pr };
	}
	const repair = pr ? repairOf(pr) : null;
	if (repair?.repair.kind === "repairing") return { kind: "repairing", pr };
	if (repair?.repair.kind === "repaired") return { kind: "repaired", pr };
	if (pr && (pr.checks === "failed" || pr.stage === "changes-requested")) {
		return { kind: "failed", pr };
	}
	if (working) return { kind: "working", pr };
	if (pr?.checks === "running") return { kind: "check-running", pr };
	if (pr?.checks === "queued") return { kind: "check-queued", pr };
	if (pr) {
		const merge = mergeOf(pr);
		if (merge?.verdict.kind === "ready") return { kind: "ready-to-merge", pr };
		if (pr.checks === "passed" || merge?.verdict.kind === "not-yet") {
			return { kind: "waits-for-merge", pr };
		}
		return { kind: "unchecked-pr", pr };
	}
	if (status.progress === "ready-to-merge" || status.progress === "review") {
		return { kind: "waits-for-merge", pr: null };
	}
	if (status.progress === "in-dev") return { kind: "in-dev", pr: null };
	if (
		hasSession ||
		phase.state === "running" ||
		status.progress === "started"
	) {
		return { kind: "quiet", pr: null };
	}
	return { kind: "not-started", pr: null };
}

/** Phases that move first, then by number; done and not started stay out. */
export function movingPhases<T extends { phase: ModelPhase; move: PhaseMove }>(
	items: readonly T[],
): T[] {
	return items
		.filter(
			(item) => item.move.kind !== "done" && item.move.kind !== "not-started",
		)
		.sort(
			(a, b) => RANK[a.move.kind] - RANK[b.move.kind] || a.phase.n - b.phase.n,
		);
}
