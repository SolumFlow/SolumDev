import { type PullRequestStatus, sameCommit } from "../phaseStatus";

/** An agent session as its own report says, reduced to what a repair needs. */
export interface RepairSessionInput {
	workspaceId: string;
	terminalId: string;
	name: string;
	state: string | null;
	ref: { kind: string; id: string; repo?: string | null } | null;
	step: string | null;
}

export interface VoormanRequestInput {
	id: string;
	kind: "reassess" | "repair" | "retest" | "merge";
	target: {
		pr?: number | null;
		repo?: string | null;
		head?: string | null;
	};
	status: "open" | "taken" | "done" | "refused";
	answer?: string | null;
	requestedAt: number;
}

export interface RetestInput {
	requestId: string;
	task: string;
	commit: string;
	replaces: string;
	at: number;
	status: "requested" | "accepted" | "failed" | "unknown";
	message: string | null;
}

export interface RepairStateInput {
	pr: PullRequestStatus;
	sessions: readonly RepairSessionInput[];
	requests: readonly VoormanRequestInput[];
	retests: readonly RetestInput[];
	voormanAlive: boolean;
	/** The project's queue can start a failed check again. */
	canRetestLocally: boolean;
}

export type RepairSession = Pick<
	RepairSessionInput,
	"workspaceId" | "terminalId" | "name" | "step"
>;

export type RepairProgress =
	| { kind: "offer" }
	| { kind: "no-voorman" }
	| { kind: "asked"; at: number }
	| { kind: "refused"; answer: string | null }
	| { kind: "repairing"; session: RepairSession | null }
	| { kind: "repaired"; session: RepairSession | null };

/** What ‘Test again’ does: the queue's own retest, or a request to the voorman. */
export type RetestRoute =
	| {
			kind: "queue";
			replaces: string;
			task: string;
			commit: string;
			/** Set when the commit is a newer head than the one that failed. */
			newHead: boolean;
	  }
	| { kind: "voorman"; head: string | null }
	| { kind: "unavailable" };

export type RetestProgress =
	| { kind: "idle" }
	| { kind: "requested"; at: number }
	| { kind: "failed"; message: string | null }
	| { kind: "unknown"; message: string | null }
	| { kind: "asked"; at: number }
	| { kind: "refused"; answer: string | null };

export interface RepairState {
	repair: RepairProgress;
	retest: RetestRoute;
	retestProgress: RetestProgress;
	primary: "repair" | "retest" | null;
}

const prNumberOf = (id: string) => Number(id.replace(/^#/, ""));

function samePr(
	pr: PullRequestStatus,
	target: { pr?: number | null; repo?: string | null },
): boolean {
	if (target.pr !== pr.number) return false;
	return (
		!target.repo ||
		!pr.repo ||
		target.repo.toLowerCase() === pr.repo.toLowerCase()
	);
}

function newest<T extends { requestedAt: number }>(items: T[]): T | null {
	return [...items].sort((a, b) => b.requestedAt - a.requestedAt)[0] ?? null;
}

/**
 * What a red PR offers: ‘Let it be repaired’ through the voorman and ‘Test
 * again’ through the queue or the voorman, and how far each one got. Null
 * when the PR is not red and no repair runs for it.
 */
export function repairState(input: RepairStateInput): RepairState | null {
	const { pr } = input;
	const red = pr.checks === "failed" || pr.stage === "changes-requested";
	const onThisPr = input.sessions.filter(
		(session) =>
			session.ref?.kind === "pr" &&
			prNumberOf(session.ref.id) === pr.number &&
			samePr(pr, { pr: pr.number, repo: session.ref.repo }),
	);
	const repairSession =
		onThisPr.find((session) => session.state === "fixing") ??
		onThisPr.find((session) => session.state === "done");
	const repairRequest = newest(
		input.requests.filter(
			(request) => request.kind === "repair" && samePr(pr, request.target),
		),
	);
	const onRequestedHead =
		!repairRequest?.target.head ||
		!pr.head ||
		sameCommit(repairRequest.target.head, pr.head);
	/** A finished repair matters until the head has a new result: still red on the same head, or a new head nobody tested yet. */
	const repairStillOpen =
		(red && onRequestedHead) || (!red && pr.checks === "missing");
	const session: RepairSession | null = repairSession
		? {
				workspaceId: repairSession.workspaceId,
				terminalId: repairSession.terminalId,
				name: repairSession.name,
				step: repairSession.step,
			}
		: null;

	let repair: RepairProgress;
	if (repairSession?.state === "fixing") {
		repair = { kind: "repairing", session };
	} else if (
		repairStillOpen &&
		(repairRequest?.status === "done" ||
			(repairSession?.state === "done" &&
				repairRequest &&
				repairRequest.status !== "refused"))
	) {
		repair = { kind: "repaired", session };
	} else if (repairRequest?.status === "taken") {
		repair = { kind: "repairing", session: null };
	} else if (repairRequest?.status === "open") {
		repair = { kind: "asked", at: repairRequest.requestedAt };
	} else if (!red) {
		return null;
	} else if (repairRequest?.status === "refused" && onRequestedHead) {
		repair = { kind: "refused", answer: repairRequest.answer ?? null };
	} else {
		repair = input.voormanAlive ? { kind: "offer" } : { kind: "no-voorman" };
	}
	if (!red && repair.kind !== "repaired" && repair.kind !== "repairing") {
		return null;
	}

	const queueFailure = pr.failures.find(
		(failure) => failure.source === "queue" && failure.logId && failure.task,
	);
	const olderFailure = pr.history.find(
		(item) => item.outcome === "failed" && item.logId && item.task,
	);
	let retest: RetestRoute;
	if (input.canRetestLocally && queueFailure?.logId && queueFailure.task) {
		retest = {
			kind: "queue",
			replaces: queueFailure.logId,
			task: queueFailure.task,
			commit: queueFailure.commit ?? pr.head ?? "",
			newHead: false,
		};
	} else if (
		input.canRetestLocally &&
		!red &&
		olderFailure?.logId &&
		olderFailure.task &&
		pr.head
	) {
		retest = {
			kind: "queue",
			replaces: olderFailure.logId,
			task: olderFailure.task,
			commit: pr.head,
			newHead: !sameCommit(olderFailure.commit, pr.head),
		};
	} else if (input.voormanAlive) {
		retest = { kind: "voorman", head: pr.head };
	} else {
		retest = { kind: "unavailable" };
	}
	if (retest.kind === "queue" && !retest.commit)
		retest = { kind: "unavailable" };

	let retestProgress: RetestProgress = { kind: "idle" };
	if (retest.kind === "queue") {
		const queueRoute = retest;
		const reservation = [...input.retests]
			.filter(
				(item) =>
					item.replaces === queueRoute.replaces &&
					sameCommit(item.commit, queueRoute.commit),
			)
			.sort((a, b) => b.at - a.at)[0];
		if (
			reservation?.status === "requested" ||
			reservation?.status === "accepted"
		) {
			retestProgress = { kind: "requested", at: reservation.at };
		} else if (
			reservation?.status === "failed" ||
			reservation?.status === "unknown"
		) {
			retestProgress = {
				kind: reservation.status,
				message: reservation.message,
			};
		}
	} else if (retest.kind === "voorman") {
		const head = retest.head;
		const request = newest(
			input.requests.filter(
				(item) =>
					item.kind === "retest" &&
					samePr(pr, item.target) &&
					(!head || !item.target.head || sameCommit(item.target.head, head)),
			),
		);
		if (request?.status === "open" || request?.status === "taken") {
			retestProgress = { kind: "asked", at: request.requestedAt };
		} else if (request?.status === "refused") {
			retestProgress = { kind: "refused", answer: request.answer ?? null };
		}
	}

	const primary =
		repair.kind === "repaired"
			? "retest"
			: repair.kind === "offer"
				? "repair"
				: repair.kind === "repairing"
					? null
					: retest.kind === "unavailable"
						? null
						: "retest";
	return { repair, retest, retestProgress, primary };
}

interface RowWithReports {
	workspaceId: string;
	name: string;
	agentSessions: ReadonlyArray<{
		terminalId: string;
		report: {
			state: string | null;
			ref: RepairSessionInput["ref"];
			step: string | null;
		} | null;
	}>;
}

/** Every agent session that wrote its own report, as a repair reads it. */
export function repairSessionsOf(
	rows: readonly RowWithReports[],
): RepairSessionInput[] {
	return rows.flatMap((row) =>
		row.agentSessions.flatMap((session) =>
			session.report
				? [
						{
							workspaceId: row.workspaceId,
							terminalId: session.terminalId,
							name: row.name,
							state: session.report.state,
							ref: session.report.ref,
							step: session.report.step,
						},
					]
				: [],
		),
	);
}
