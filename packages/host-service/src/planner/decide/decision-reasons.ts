export const DECISIONS = [
	"start",
	"resume",
	"wait",
	"needs-review",
	"done",
] as const;
export type Decision = (typeof DECISIONS)[number];

/** The host sends only these codes and their parameters; the app turns them into text. */
export const REASON_CODES = [
	"ready",
	"running",
	"file-overlap",
	"depends-on-open-phase",
	"depends-unknown",
	"status-unknown",
	"plan-not-approved",
	"plan-paused",
	"plan-limit-two-live",
	"capacity-full",
	"capacity-repair-only",
	"capacity-small-work-only",
	"machine-busy",
	"stale-measurement",
	"source-missing",
	"files-unknown",
	"emergency-stop",
	"new-starts-paused",
	"owner-unknown",
	"existing-work-unlinked",
	"pr-open",
	"in-review",
	"done",
	"no-file-overlap",
	"all-checks-pass",
	"no-candidate",
] as const;
export type ReasonCode = (typeof REASON_CODES)[number];

export type ReasonParams = Record<string, string | number | boolean | null>;

export interface Reason {
	code: ReasonCode;
	params: ReasonParams;
}

export const NEXT_ACTIONS = [
	"register-assignment",
	"link-existing-work",
	"wait-for-phase",
	"wait-for-review",
	"wait-for-pull-request",
	"wait-for-capacity",
	"wait-for-machine",
	"wait-for-source",
	"wait-for-owner",
	"wait-for-approval",
	"resume-plan",
	"resume-new-starts",
	"release-emergency-stop",
	"decide",
	"none",
] as const;
export type NextAction = (typeof NEXT_ACTIONS)[number];

/** Where a phase shows on the board: running work, the queue, or work without a building session. */
export const PHASE_GROUPS = ["running", "queue", "unattended", "done"] as const;
export type PhaseGroup = (typeof PHASE_GROUPS)[number];

export function reason(code: ReasonCode, params: ReasonParams = {}): Reason {
	return { code, params };
}

export const SNAPSHOT_PROBLEMS = [
	"unsupported-version",
	"invalid-schema",
	"source-unknown",
	"source-failed",
	"stale",
	"measured-in-future",
	"plan-unreadable",
	"pull-request-unreadable",
	"pull-requests-unwatched",
] as const;
/** Why a project reader returned nothing to parse. Each blocks only its own project. */
export const READER_PROBLEMS = [
	"untrusted-version",
	"producer-missing",
	"producer-failed",
	"timeout",
	"output-too-large",
	"not-json",
] as const;
export type SnapshotProblemCode =
	| (typeof SNAPSHOT_PROBLEMS)[number]
	| (typeof READER_PROBLEMS)[number];
