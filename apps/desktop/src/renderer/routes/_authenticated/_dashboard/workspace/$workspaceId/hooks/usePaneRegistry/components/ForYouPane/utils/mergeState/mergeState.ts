import { type PullRequestStatus, sameCommit } from "../phaseStatus";

export type MergeConditionName = "checks" | "review" | "no-rerun";

export interface MergeCondition {
	name: MergeConditionName;
	value: "yes" | "no" | "unknown";
	reason: string | null;
}

export interface PullRequestVerdictInput {
	number: number;
	repo: string | null;
	head: string;
	conditions: MergeCondition[];
	conflict: string | null;
	measuredAt: string;
}

export interface MergeRequestInput {
	id: string;
	kind: string;
	target: { pr?: number | null; repo?: string | null; head?: string | null };
	more?: Array<{
		pr?: number | null;
		repo?: string | null;
		head?: string | null;
	}> | null;
	results?: Array<{
		pr: number;
		repo?: string | null;
		status: "done" | "refused";
		answer?: string | null;
	}> | null;
	status: "open" | "taken" | "done" | "refused";
	answer?: string | null;
	requestedAt: number;
}

export interface MergeStateInput {
	pr: PullRequestStatus;
	/** The voorman's last round; null when there is none or the host predates it. */
	round: {
		roundAt: string;
		nextRoundAt: string | null;
		pullRequests: PullRequestVerdictInput[];
	} | null;
	requests: readonly MergeRequestInput[];
	voormanAlive: boolean;
	now: number;
}

/** After this, a merge request that did not merge the PR no longer blocks a new one. */
export const MERGE_REQUEST_COUNTS_MS = 60 * 60_000;

/** Without a known next round, a verdict counts this long. */
export const DEFAULT_ROUND_MS = 60 * 60_000;
const GRACE_MS = 10 * 60_000;

export type MergeVerdict =
	/** No verdict for this head in a recent round: the app offers no merge. */
	| { kind: "unknown" }
	| {
			kind: "not-yet";
			conditions: MergeCondition[];
			firstReason: string | null;
			conflict: string | null;
	  }
	| { kind: "ready"; conditions: MergeCondition[] };

export type MergeProgress =
	| { kind: "idle" }
	| { kind: "asked"; at: number }
	| { kind: "merging" }
	| { kind: "refused"; answer: string | null };

export interface MergeState {
	verdict: MergeVerdict;
	progress: MergeProgress;
	nextRoundAt: number | null;
	/** Merge shows only when the verdict is ready, the voorman lives, and nothing runs yet. */
	canMerge: boolean;
}

const timeOf = (value: string | null) => {
	if (!value) return null;
	const parsed = Date.parse(value);
	return Number.isNaN(parsed) ? null : parsed;
};

function samePr(
	pr: PullRequestStatus,
	target: { pr?: number | null; repo?: string | null },
): boolean {
	return (
		target.pr === pr.number &&
		(!target.repo ||
			!pr.repo ||
			target.repo.toLowerCase() === pr.repo.toLowerCase())
	);
}

/** Whether the voorman would merge this PR now, and how far a merge request got. Null for a closed or merged PR. */
export function mergeState(input: MergeStateInput): MergeState | null {
	const { pr, round, now } = input;
	if (pr.stage === "merged" || pr.stage === "closed" || pr.stage === "draft") {
		return null;
	}
	const roundAt = timeOf(round?.roundAt ?? null);
	const nextRoundAt = timeOf(round?.nextRoundAt ?? null);
	const maxAge =
		roundAt !== null && nextRoundAt !== null && nextRoundAt > roundAt
			? nextRoundAt - roundAt + GRACE_MS
			: DEFAULT_ROUND_MS + GRACE_MS;
	const found = round?.pullRequests.find((item) =>
		samePr(pr, { pr: item.number, repo: item.repo }),
	);
	const measuredAt = timeOf(found?.measuredAt ?? null);
	let verdict: MergeVerdict;
	if (
		!found ||
		measuredAt === null ||
		now - measuredAt > maxAge ||
		!sameCommit(found.head, pr.head)
	) {
		verdict = { kind: "unknown" };
	} else {
		const all = (["checks", "review", "no-rerun"] as const).map(
			(name) =>
				found.conditions.find((condition) => condition.name === name) ?? {
					name,
					value: "unknown" as const,
					reason: null,
				},
		);
		const ready =
			all.every((condition) => condition.value === "yes") && !found.conflict;
		verdict = ready
			? { kind: "ready", conditions: all }
			: {
					kind: "not-yet",
					conditions: all,
					firstReason:
						found.conflict ??
						all.find((condition) => condition.value !== "yes")?.reason ??
						null,
					conflict: found.conflict,
				};
	}

	const mine = input.requests
		.filter(
			(request) =>
				request.kind === "merge" &&
				now - request.requestedAt < MERGE_REQUEST_COUNTS_MS &&
				[request.target, ...(request.more ?? [])].some(
					(target) =>
						samePr(pr, target) &&
						(!target.head || !pr.head || sameCommit(target.head, pr.head)),
				),
		)
		.sort((a, b) => b.requestedAt - a.requestedAt)[0];
	const result = mine?.results?.find((item) => samePr(pr, item));
	let progress: MergeProgress = { kind: "idle" };
	if (result?.status === "refused") {
		progress = { kind: "refused", answer: result.answer ?? null };
	} else if (result?.status === "done") {
		progress = { kind: "merging" };
	} else if (mine?.status === "open") {
		progress = { kind: "asked", at: mine.requestedAt };
	} else if (mine?.status === "taken") {
		progress = { kind: "merging" };
	} else if (mine?.status === "refused") {
		progress = { kind: "refused", answer: mine.answer ?? null };
	} else if (mine?.status === "done") {
		progress = { kind: "merging" };
	}

	return {
		verdict,
		progress,
		nextRoundAt,
		canMerge:
			verdict.kind === "ready" &&
			input.voormanAlive &&
			(progress.kind === "idle" || progress.kind === "refused"),
	};
}
