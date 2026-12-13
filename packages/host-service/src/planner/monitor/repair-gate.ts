export const REPAIR_STATES = [
	"probe",
	"passed",
	"failed",
	"cancelled",
] as const;
export type RepairState = (typeof REPAIR_STATES)[number];

export interface RepairAttempt {
	attempt: number;
	failedHeadSha: string;
	headSha: string;
	baseSha: string | null;
	probeTest: string | null;
	state: RepairState;
}

export interface CheckOnHead {
	headSha: string | null;
	testedBaseSha: string | null;
	state:
		| "waiting-github"
		| "waiting-server-queue"
		| "running"
		| "failed"
		| "passed"
		| "cancelled";
}

export type GateStep =
	| { kind: "none" }
	| {
			kind: "start-attempt";
			attempt: number;
			failedHeadSha: string;
			headSha: string;
			baseSha: string | null;
			probeTest: string | null;
	  }
	| {
			kind: "finish-attempt";
			attempt: number;
			state: Exclude<RepairState, "probe">;
	  };

export const MAX_FAILED_REPAIRS = 2;

/** What the gate allows to run for the current head: one probe first, the rest only after it passed. */
export function releasedTests(
	attempt: RepairAttempt | undefined,
	tests: string[],
): {
	probeOnly: boolean;
	tests: string[];
} {
	if (!attempt || attempt.state === "passed")
		return { probeOnly: false, tests };
	if (attempt.state === "probe")
		return {
			probeOnly: true,
			tests: attempt.probeTest ? [attempt.probeTest] : [],
		};
	return { probeOnly: false, tests: [] };
}

/**
 * The next step of the repair gate for one pull request. A new head after a failure starts an
 * attempt. Only a result on the attempt's own head and base counts. A cancel is respected and
 * is no failure. After the second failed attempt the gate asks one decision and starts nothing.
 */
export function nextGateStep(args: {
	attempts: RepairAttempt[];
	check: CheckOnHead;
	lastFailedHeadSha: string | null;
	baseSha: string | null;
	tests: string[];
}): GateStep {
	const { attempts, check } = args;
	const latest = attempts.at(-1);
	if (latest?.state === "probe" && check.headSha === latest.headSha) {
		const sameBase =
			latest.baseSha === null || check.testedBaseSha === latest.baseSha;
		if (check.state === "cancelled")
			return {
				kind: "finish-attempt",
				attempt: latest.attempt,
				state: "cancelled",
			};
		if (!sameBase) return { kind: "none" };
		if (check.state === "passed" || check.state === "failed") {
			return {
				kind: "finish-attempt",
				attempt: latest.attempt,
				state: check.state,
			};
		}
		return { kind: "none" };
	}
	const failedSoFar = attempts.filter(
		(attempt) => attempt.state === "failed",
	).length;
	if (failedSoFar >= MAX_FAILED_REPAIRS) return { kind: "none" };
	const repaired =
		args.lastFailedHeadSha !== null &&
		check.headSha !== null &&
		check.headSha !== args.lastFailedHeadSha &&
		!attempts.some((attempt) => attempt.headSha === check.headSha);
	if (!repaired) return { kind: "none" };
	return {
		kind: "start-attempt",
		attempt: attempts.length + 1,
		failedHeadSha: args.lastFailedHeadSha as string,
		headSha: check.headSha as string,
		baseSha: args.baseSha,
		probeTest: args.tests[0] ?? null,
	};
}

export const needsDecision = (attempts: RepairAttempt[]): boolean =>
	attempts.filter((attempt) => attempt.state === "failed").length >=
	MAX_FAILED_REPAIRS;
