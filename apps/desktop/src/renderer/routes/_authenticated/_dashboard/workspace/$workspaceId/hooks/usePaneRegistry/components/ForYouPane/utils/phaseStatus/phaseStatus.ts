/** A PR linked to phases, with what the host last read from GitHub. */
export interface PhasePullRequestInput {
	number: number;
	repo: string | null;
	phases: number[];
	/** A session or the voorman linked it; otherwise it is only a suggestion. */
	confirmed: boolean;
	detail: {
		title: string;
		url: string;
		state: string;
		isDraft: boolean;
		headSha: string;
		headBranch?: string;
		reviewDecision: string | null;
		checks: { name: string; status: string; url: string | null }[];
		mergedAt: number | null;
		lastFetchedAt: number | null;
	} | null;
}

export interface CheckStepInput {
	name: string;
	outcome: "passed" | "failed" | "not-run" | "cancelled";
	minutes: number | null;
	firstError: string | null;
}

/** One finished attempt from the check queue, with the computer that ran it. */
export interface CheckAttemptInput {
	/** Which check it is, such as `ci:local`; each check keeps its own newest result. */
	task?: string;
	label: string;
	branch: string | null;
	commit: string | null;
	outcome: "passed" | "failed" | "cancelled" | "unknown";
	startedAt: string;
	logId: string | null;
	runId?: string | null;
	attempt?: number | null;
	testedCommit?: string | null;
	pr?: number | null;
	steps?: CheckStepInput[];
	cause?: string | null;
	computer: string;
	reachable: boolean;
	measuredAt: string;
}

/** A check that runs or waits in the queue now. */
export interface LiveCheckInput {
	label: string;
	branch: string | null;
	commit: string | null;
	state: "running" | "queued";
	computer: string;
	reachable: boolean;
	measuredAt: string;
}

export interface CheckEvidence {
	attempts: CheckAttemptInput[];
	live: LiveCheckInput[];
}

export const NO_CHECK_EVIDENCE: CheckEvidence = { attempts: [], live: [] };

interface SnapshotLike {
	computers: {
		name: string;
		reachable: boolean;
		measuredAt: string;
		lanes: {
			running: {
				label: string;
				branch: string | null;
				commit: string | null;
			} | null;
			waiting: {
				label: string;
				branch: string | null;
				commit: string | null;
			}[];
		}[];
		recent: Omit<CheckAttemptInput, "computer" | "reachable" | "measuredAt">[];
	}[];
}

/** The queue's attempts and live checks, each with the computer it is on. */
export function checkEvidenceOf(
	snapshot: SnapshotLike | null | undefined,
): CheckEvidence {
	if (!snapshot) return NO_CHECK_EVIDENCE;
	const attempts: CheckAttemptInput[] = [];
	const live: LiveCheckInput[] = [];
	for (const computer of snapshot.computers) {
		const on = {
			computer: computer.name,
			reachable: computer.reachable,
			measuredAt: computer.measuredAt,
		};
		for (const recent of computer.recent) attempts.push({ ...recent, ...on });
		for (const lane of computer.lanes) {
			if (lane.running) live.push({ ...lane.running, state: "running", ...on });
			for (const entry of lane.waiting)
				live.push({ ...entry, state: "queued", ...on });
		}
	}
	return { attempts, live };
}

/** Older than this, a queue read says nothing about what runs now. */
export const CHECK_EVIDENCE_STALE_MS = 30_000;

/**
 * Evidence from a read that is no longer refreshed: nothing counts as running
 * any more, and each result shows when it was last seen.
 */
export function agedCheckEvidence(
	evidence: CheckEvidence,
	readAt: number,
	now: number,
): CheckEvidence {
	if (now - readAt <= CHECK_EVIDENCE_STALE_MS) return evidence;
	const seenAt = new Date(readAt).toISOString();
	return {
		attempts: evidence.attempts.map((attempt) => ({
			...attempt,
			reachable: false,
			measuredAt: seenAt,
		})),
		live: [],
	};
}

export type PullRequestStage =
	| "draft"
	| "open"
	| "merge-queue"
	| "changes-requested"
	| "merged"
	| "closed"
	| "unknown";

/** What the checks on the PR's current head say. A missing result never counts as passed. */
export type ChecksVerdict =
	| "passed"
	| "failed"
	| "running"
	| "queued"
	| "outstanding"
	| "unconfirmed"
	| "missing";

export interface CheckFailure {
	source: "queue" | "github";
	/** The queue task that ran it, which a retest repeats; null for GitHub. */
	task: string | null;
	/** The failed step, or the check's own name. */
	name: string;
	firstError: string | null;
	/** Written by the voorman or a fixing session; never guessed. */
	cause: string | null;
	commit: string | null;
	at: number | null;
	logId: string | null;
	url: string | null;
}

export interface PullRequestStatus {
	number: number;
	repo: string | null;
	url: string | null;
	title: string | null;
	/** The PR's head commit as GitHub last reported it. */
	head: string | null;
	phases: number[];
	confirmed: boolean;
	stage: PullRequestStage;
	checks: ChecksVerdict;
	/** Every red result on the current head, from the queue and from GitHub. */
	failures: CheckFailure[];
	/** Set when the computer that holds the newest evidence did not answer. */
	lastSeen: number | null;
	/** Attempts on an older head or replaced by a newer attempt, newest first. */
	history: CheckHistoryItem[];
}

export interface CheckHistoryItem {
	label: string;
	task: string | null;
	logId: string | null;
	outcome: CheckAttemptInput["outcome"];
	commit: string | null;
	at: number;
	failedStep: string | null;
}

export type PhaseProgress =
	| "todo"
	| "started"
	| "review"
	| "ready-to-merge"
	| "in-dev"
	| "done"
	| "cancelled";

export type PhaseSignal =
	| { kind: "questions"; count: number }
	| { kind: "action"; id: string; title: string }
	| { kind: "dependency"; phase: number }
	| { kind: "pull-request"; pr: PullRequestStatus }
	| { kind: "session"; name: string; working: boolean };

export type NextOwner = "you" | "session" | "voorman" | "nobody";

export interface PhaseNextStep {
	owner: NextOwner;
	/** What the step is about; null when nothing is left. */
	signal: PhaseSignal | null;
	verb:
		| "answer"
		| "do"
		| "fix"
		| "merge"
		| "accept"
		| "wait"
		| "work"
		| "start"
		| "none";
}

export interface PhaseStatus {
	progress: PhaseProgress;
	/** Everything that holds the phase, none hidden behind another. */
	signals: PhaseSignal[];
	next: PhaseNextStep;
}

export interface PhaseStatusInput {
	n: number;
	/** As the phase file writes it, normalized. */
	fileStatus: string;
	dependencies: number[];
	sessionName: string | null;
	/** The session's agent works now; a status file alone does not say so. */
	sessionWorking: boolean;
	questionCount: number;
	actions: { id: string; title: string; ready: boolean }[];
}

/** A phase with nothing that holds it, such as a done one. */
export function quietPhaseStatus(progress: PhaseProgress): PhaseStatus {
	return {
		progress,
		signals: [],
		next: { owner: "nobody", signal: null, verb: "none" },
	};
}

const FINISHED = new Set(["completed", "done"]);
const CANCELLED = new Set(["cancelled", "canceled"]);
const STARTED = new Set(["in-progress", "in-review"]);

function bareBranch(branch: string): string {
	return branch.replace(/^refs\/heads\//, "");
}

/** Short and full ids of one commit are the same commit. */
export function sameCommit(
	a: string | null | undefined,
	b: string | null | undefined,
): boolean {
	if (!a || !b) return false;
	const x = a.toLowerCase();
	const y = b.toLowerCase();
	const shorter = Math.min(x.length, y.length);
	return shorter >= 7 && x.slice(0, shorter) === y.slice(0, shorter);
}

function timeOf(value: string): number {
	const time = Date.parse(value);
	return Number.isNaN(time) ? 0 : time;
}

function stageOf(detail: PhasePullRequestInput["detail"]): PullRequestStage {
	if (!detail) return "unknown";
	const state = detail.state.toLowerCase();
	if (state === "merged") return "merged";
	if (state === "closed") return "closed";
	if (state === "draft" || detail.isDraft) return "draft";
	if (state === "queued") return "merge-queue";
	if (state !== "open") return "unknown";
	const review = detail.reviewDecision?.toLowerCase();
	return review === "changes_requested" ? "changes-requested" : "open";
}

function belongsTo(
	pr: PhasePullRequestInput,
	check: { branch: string | null; pr?: number | null },
): boolean {
	if (check.pr != null) return check.pr === pr.number;
	const head = pr.detail?.headBranch;
	return !!head && !!check.branch && bareBranch(check.branch) === head;
}

/** The PR head the attempt was for; `testedCommit` is the merge result it ran on. */
function headCommitOf(attempt: CheckAttemptInput): string | null {
	return attempt.commit ?? attempt.testedCommit ?? null;
}

const checkOf = (check: { task?: string; label: string }) =>
	check.task ?? check.label;

/** Per check, the newest passed or failed attempt; a cancelled one only when nothing decided. */
function decisiveAttempts(onHead: CheckAttemptInput[]): CheckAttemptInput[] {
	const byCheck = new Map<string, CheckAttemptInput[]>();
	for (const attempt of onHead) {
		const list = byCheck.get(checkOf(attempt)) ?? [];
		list.push(attempt);
		byCheck.set(checkOf(attempt), list);
	}
	return [...byCheck.values()].map(
		(list) =>
			list.find(
				(attempt) =>
					attempt.outcome === "passed" || attempt.outcome === "failed",
			) ?? (list[0] as CheckAttemptInput),
	);
}

function failedStepOf(attempt: CheckAttemptInput): CheckStepInput | null {
	return attempt.steps?.find((step) => step.outcome === "failed") ?? null;
}

/** The PR with its stage and the newest confirmed evidence on its current head. */
export function pullRequestStatus(
	pr: PhasePullRequestInput,
	evidence: CheckEvidence,
): PullRequestStatus {
	const head = pr.detail?.headSha ?? null;
	const attempts = evidence.attempts
		.filter((attempt) => belongsTo(pr, attempt))
		.sort(
			(a, b) =>
				timeOf(b.startedAt) - timeOf(a.startedAt) ||
				(b.attempt ?? 0) - (a.attempt ?? 0),
		);
	const onHead = attempts.filter((attempt) =>
		sameCommit(headCommitOf(attempt), head),
	);
	const decisive = decisiveAttempts(onHead);
	const live = evidence.live.filter(
		(check) =>
			belongsTo(pr, check) &&
			(check.commit === null || sameCommit(check.commit, head)),
	);
	const retrying = new Set(live.map((check) => check.label));
	const failures: CheckFailure[] = [];
	for (const attempt of decisive) {
		if (attempt.outcome !== "failed" || retrying.has(attempt.label)) continue;
		const step = failedStepOf(attempt);
		failures.push({
			source: "queue",
			task: attempt.task ?? null,
			name: step?.name ?? attempt.label,
			firstError: step?.firstError ?? null,
			cause: attempt.cause ?? null,
			commit: headCommitOf(attempt),
			at: timeOf(attempt.startedAt),
			logId: attempt.logId,
			url: null,
		});
	}
	const github = pr.detail?.checks ?? [];
	for (const check of github) {
		if (check.status !== "failure") continue;
		failures.push({
			source: "github",
			task: null,
			name: check.name,
			firstError: null,
			cause: null,
			commit: head,
			at: pr.detail?.lastFetchedAt ?? null,
			logId: null,
			url: check.url,
		});
	}
	const githubPending = github.some((check) => check.status === "pending");
	const unconfirmed =
		github.some(
			(check) => check.status === "cancelled" || check.status === "skipped",
		) ||
		decisive.some(
			(attempt) =>
				attempt.outcome === "cancelled" ||
				attempt.outcome === "unknown" ||
				(attempt.outcome === "passed" &&
					(attempt.steps ?? []).some(
						(step) =>
							step.outcome === "not-run" || step.outcome === "cancelled",
					)),
		);
	const checks: ChecksVerdict = live.some((check) => check.state === "running")
		? "running"
		: live.length > 0
			? "queued"
			: failures.length > 0
				? "failed"
				: githubPending
					? "outstanding"
					: unconfirmed
						? "unconfirmed"
						: decisive.some((attempt) => attempt.outcome === "passed") ||
								(github.length > 0 &&
									github.every((check) => check.status === "success"))
							? "passed"
							: "missing";
	const source = live[0] ?? decisive[0];
	const lastSeen =
		source && !source.reachable ? timeOf(source.measuredAt) : null;
	const history = attempts
		.filter((attempt) => !decisive.includes(attempt))
		.map((attempt) => ({
			label: attempt.label,
			task: attempt.task ?? null,
			logId: attempt.logId,
			outcome: attempt.outcome,
			commit: headCommitOf(attempt),
			at: timeOf(attempt.startedAt),
			failedStep: failedStepOf(attempt)?.name ?? null,
		}));
	return {
		number: pr.number,
		repo: pr.repo,
		url: pr.detail?.url ?? null,
		title: pr.detail?.title ?? null,
		head,
		phases: pr.phases,
		confirmed: pr.confirmed,
		stage: stageOf(pr.detail),
		checks,
		failures,
		lastSeen,
		history,
	};
}

function isOpen(pr: PullRequestStatus): boolean {
	return (
		pr.stage === "open" ||
		pr.stage === "draft" ||
		pr.stage === "changes-requested" ||
		pr.stage === "merge-queue"
	);
}

function readyToMerge(pr: PullRequestStatus): boolean {
	return (
		(pr.stage === "open" || pr.stage === "merge-queue") &&
		pr.checks === "passed"
	);
}

/** How far a phase is and what holds it; pure, so every view shows the same. */
export function phaseStatus(
	phase: PhaseStatusInput,
	pullRequests: PullRequestStatus[],
	doneOf: (n: number) => boolean,
): PhaseStatus {
	const prs = pullRequests.filter(
		(pr) => pr.confirmed && pr.phases.includes(phase.n),
	);
	const open = prs.filter(isOpen);
	const merged = prs.some((pr) => pr.stage === "merged");
	const status = phase.fileStatus;
	const progress: PhaseProgress = CANCELLED.has(status)
		? "cancelled"
		: open.length > 0
			? open.every(readyToMerge)
				? "ready-to-merge"
				: "review"
			: FINISHED.has(status)
				? "done"
				: merged
					? "in-dev"
					: STARTED.has(status) || phase.sessionName
						? "started"
						: "todo";
	const signals: PhaseSignal[] = [];
	if (progress === "done" || progress === "cancelled") {
		return quietPhaseStatus(progress);
	}
	if (phase.questionCount > 0)
		signals.push({ kind: "questions", count: phase.questionCount });
	for (const action of phase.actions)
		signals.push({ kind: "action", id: action.id, title: action.title });
	for (const n of phase.dependencies)
		if (!doneOf(n)) signals.push({ kind: "dependency", phase: n });
	for (const pr of prs)
		if (pr.stage !== "closed" || open.length === 0)
			signals.push({ kind: "pull-request", pr });
	if (phase.sessionName)
		signals.push({
			kind: "session",
			name: phase.sessionName,
			working: phase.sessionWorking,
		});
	return {
		progress,
		signals,
		next: nextStep(progress, signals, phase.actions),
	};
}

function nextStep(
	progress: PhaseProgress,
	signals: PhaseSignal[],
	actions: PhaseStatusInput["actions"],
): PhaseNextStep {
	const find = <K extends PhaseSignal["kind"]>(
		kind: K,
		test: (signal: Extract<PhaseSignal, { kind: K }>) => boolean = () => true,
	) =>
		signals.find(
			(signal): signal is Extract<PhaseSignal, { kind: K }> =>
				signal.kind === kind &&
				test(signal as Extract<PhaseSignal, { kind: K }>),
		);
	const session = find("session");
	const questions = find("questions");
	if (questions) return { owner: "you", signal: questions, verb: "answer" };
	const ready = find("action", (signal) =>
		actions.some((action) => action.id === signal.id && action.ready),
	);
	if (ready) return { owner: "you", signal: ready, verb: "do" };
	const red = find("pull-request", (signal) => signal.pr.checks === "failed");
	if (red)
		return { owner: session ? "session" : "voorman", signal: red, verb: "fix" };
	const changes = find(
		"pull-request",
		(signal) => signal.pr.stage === "changes-requested",
	);
	if (changes)
		return {
			owner: session ? "session" : "voorman",
			signal: changes,
			verb: "fix",
		};
	const dependency = find("dependency");
	if (dependency) return { owner: "nobody", signal: dependency, verb: "wait" };
	const checking = find("pull-request", (signal) =>
		["running", "queued", "outstanding"].includes(signal.pr.checks),
	);
	if (checking) return { owner: "nobody", signal: checking, verb: "wait" };
	if (progress === "ready-to-merge") {
		const pr = find("pull-request", (signal) => readyToMerge(signal.pr));
		return { owner: "voorman", signal: pr ?? null, verb: "merge" };
	}
	if (progress === "in-dev")
		return { owner: "you", signal: null, verb: "accept" };
	const waiting = find("action");
	if (waiting) return { owner: "nobody", signal: waiting, verb: "wait" };
	if (session) return { owner: "session", signal: session, verb: "work" };
	if (progress === "review") {
		const pr = find("pull-request");
		return { owner: "voorman", signal: pr ?? null, verb: "wait" };
	}
	return { owner: "nobody", signal: null, verb: "start" };
}
