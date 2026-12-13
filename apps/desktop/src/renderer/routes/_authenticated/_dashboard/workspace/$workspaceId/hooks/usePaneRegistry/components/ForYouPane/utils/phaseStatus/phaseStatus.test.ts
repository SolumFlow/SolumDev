import { describe, expect, test } from "bun:test";
import {
	agedCheckEvidence,
	type CheckAttemptInput,
	type CheckEvidence,
	type PhasePullRequestInput,
	type PhaseStatusInput,
	phaseStatus,
	pullRequestStatus,
} from "./phaseStatus";

const HEAD = "bbce8341aa00";
const OLD = "a1b2c3d4ee00";

function pr(
	number: number,
	phases: number[],
	detail: Partial<NonNullable<PhasePullRequestInput["detail"]>> = {},
): PhasePullRequestInput {
	return {
		number,
		repo: "solumflow/platform",
		phases,
		confirmed: true,
		detail: {
			title: `PR ${number}`,
			url: `https://github.com/x/${number}`,
			state: "open",
			isDraft: false,
			headSha: HEAD,
			headBranch: `branch-${number}`,
			reviewDecision: null,
			checks: [],
			mergedAt: null,
			lastFetchedAt: 1_000,
			...detail,
		},
	};
}

function attempt(
	outcome: CheckAttemptInput["outcome"],
	commit: string,
	startedAt: string,
	extra: Partial<CheckAttemptInput> = {},
): CheckAttemptInput {
	return {
		label: "PR #503",
		branch: "branch-503",
		commit,
		outcome,
		startedAt,
		logId: null,
		computer: "Testserver",
		reachable: true,
		measuredAt: "2026-12-12T12:00:00Z",
		...extra,
	};
}

const evidence = (attempts: CheckAttemptInput[]): CheckEvidence => ({
	attempts,
	live: [],
});

function phase(
	n: number,
	extra: Partial<PhaseStatusInput> = {},
): PhaseStatusInput {
	return {
		n,
		fileStatus: "in-progress",
		dependencies: [],
		sessionName: null,
		sessionWorking: false,
		questionCount: 0,
		actions: [],
		...extra,
	};
}

describe("pullRequestStatus", () => {
	test("old green attempts stay history when GitHub reports red on the current head", () => {
		const status = pullRequestStatus(
			pr(503, [13], {
				checks: [
					{ name: "lokaal / ci", status: "success", url: null },
					{ name: "lokaal / pr", status: "failure", url: "https://x/pr" },
				],
			}),
			evidence([
				attempt("passed", OLD, "2026-12-11T08:00:00Z"),
				attempt("passed", OLD, "2026-12-11T09:00:00Z"),
				attempt("passed", OLD, "2026-12-11T10:00:00Z"),
			]),
		);
		expect(status.checks).toBe("failed");
		expect(status.failures).toEqual([
			expect.objectContaining({
				source: "github",
				name: "lokaal / pr",
				commit: HEAD,
			}),
		]);
		expect(status.history).toHaveLength(3);
	});

	test("the failed step of the newest attempt on the head is the line to show", () => {
		const status = pullRequestStatus(
			pr(503, [13]),
			evidence([
				attempt("failed", HEAD.slice(0, 7), "2026-12-12T10:00:00Z", {
					pr: 503,
					steps: [
						{
							name: "typecheck",
							outcome: "passed",
							minutes: 3,
							firstError: null,
						},
						{
							name: "e2e part 1 of 3",
							outcome: "failed",
							minutes: 1,
							firstError: "could not start: port 5400 in use",
						},
						{
							name: "e2e part 2 of 3",
							outcome: "not-run",
							minutes: null,
							firstError: null,
						},
					],
				}),
			]),
		);
		expect(status.failures[0]).toMatchObject({
			source: "queue",
			name: "e2e part 1 of 3",
			firstError: "could not start: port 5400 in use",
			cause: null,
		});
	});

	test("an older failure that arrives later does not replace a newer pass on the head", () => {
		const status = pullRequestStatus(
			pr(503, [13]),
			evidence([
				attempt("passed", HEAD, "2026-12-12T11:00:00Z", { attempt: 2 }),
				attempt("failed", OLD, "2026-12-12T12:00:00Z", { attempt: 3 }),
				attempt("failed", HEAD, "2026-12-12T10:00:00Z", { attempt: 1 }),
			]),
		);
		expect(status.checks).toBe("passed");
		expect(status.failures).toEqual([]);
	});

	test("a running retry replaces the failure in the main line but a red GitHub check stays", () => {
		const status = pullRequestStatus(
			pr(503, [13], {
				checks: [{ name: "lokaal / pr", status: "failure", url: null }],
			}),
			{
				attempts: [attempt("failed", HEAD, "2026-12-12T10:00:00Z")],
				live: [
					{
						label: "PR #503",
						branch: "branch-503",
						commit: HEAD,
						state: "running",
						computer: "Testserver",
						reachable: false,
						measuredAt: "2026-12-12T11:00:00Z",
					},
				],
			},
		);
		expect(status.checks).toBe("running");
		expect(status.failures.map((failure) => failure.source)).toEqual([
			"github",
		]);
		expect(status.lastSeen).toBe(Date.parse("2026-12-12T11:00:00Z"));
	});

	test("a skipped required check or no result at all is never a pass", () => {
		const skipped = pullRequestStatus(
			pr(1, [1], {
				checks: [
					{ name: "e2e", status: "skipped", url: null },
					{ name: "ci", status: "success", url: null },
				],
			}),
			evidence([]),
		);
		expect(skipped.checks).toBe("unconfirmed");
		expect(pullRequestStatus(pr(2, [1]), evidence([])).checks).toBe("missing");
	});
});

test("each check keeps its own result: a later pass of one does not hide another's failure", () => {
	const status = pullRequestStatus(
		pr(503, [13]),
		evidence([
			attempt("passed", HEAD, "2026-12-12T10:05:00Z", {
				task: "typecheck",
				label: "typecheck",
			}),
			attempt("cancelled", HEAD, "2026-12-12T10:10:00Z", {
				task: "ci:local",
				label: "ci:local",
			}),
			attempt("failed", HEAD, "2026-12-12T10:00:00Z", {
				task: "ci:local",
				label: "ci:local",
			}),
		]),
	);
	expect(status.checks).toBe("failed");
	expect(status.failures.map((failure) => failure.name)).toEqual(["ci:local"]);
});

test("draft and merge-queue PRs keep a finished phase open", () => {
	const draft = pullRequestStatus(
		pr(1, [2], { state: "draft", isDraft: true }),
		evidence([]),
	);
	const queued = pullRequestStatus(
		pr(2, [2], { state: "queued" }),
		evidence([]),
	);
	expect(draft.stage).toBe("draft");
	expect(queued.stage).toBe("merge-queue");
	for (const item of [draft, queued])
		expect(
			phaseStatus(phase(2, { fileStatus: "completed" }), [item], () => false)
				.progress,
		).not.toBe("done");
});

describe("phaseStatus", () => {
	const done = () => false;

	test("one PR for two phases shows on both; a second open PR keeps the phase from done", () => {
		const shared = pullRequestStatus(pr(522, [4, 8]), evidence([]));
		const second = pullRequestStatus(pr(530, [8]), evidence([]));
		const merged = pullRequestStatus(
			pr(531, [8], { state: "merged" }),
			evidence([]),
		);
		expect(phaseStatus(phase(4), [shared], done).signals).toEqual([
			{ kind: "pull-request", pr: shared },
		]);
		const eight = phaseStatus(
			phase(8, { fileStatus: "completed" }),
			[shared, second, merged],
			done,
		);
		expect(eight.progress).toBe("review");
		expect(eight.signals).toHaveLength(3);
	});

	test("green and open is ready to merge; merged without acceptance is in dev; then done", () => {
		const green = pullRequestStatus(
			pr(9, [6], { checks: [{ name: "ci", status: "success", url: null }] }),
			evidence([]),
		);
		const ready = phaseStatus(phase(6), [green], done);
		expect(ready.progress).toBe("ready-to-merge");
		expect(ready.next).toMatchObject({ owner: "voorman", verb: "merge" });
		const merged = pullRequestStatus(
			pr(9, [6], { state: "merged" }),
			evidence([]),
		);
		expect(phaseStatus(phase(6), [merged], done).progress).toBe("in-dev");
		expect(
			phaseStatus(phase(6, { fileStatus: "completed" }), [merged], done)
				.progress,
		).toBe("done");
		const closed = pullRequestStatus(
			pr(9, [6], { state: "closed" }),
			evidence([]),
		);
		expect(phaseStatus(phase(6), [closed], done).progress).toBe("started");
	});

	test("a red check, a working session and an open question all stay visible", () => {
		const red = pullRequestStatus(
			pr(503, [13], { checks: [{ name: "pr", status: "failure", url: null }] }),
			evidence([]),
		);
		const status = phaseStatus(
			phase(13, {
				sessionName: "Plate 13",
				questionCount: 1,
				dependencies: [12],
			}),
			[red],
			done,
		);
		expect(status.signals.map((signal) => signal.kind)).toEqual([
			"questions",
			"dependency",
			"pull-request",
			"session",
		]);
		expect(status.next).toMatchObject({ owner: "you", verb: "answer" });
		const withoutQuestion = phaseStatus(
			phase(13, { sessionName: "Plate 13" }),
			[red],
			done,
		);
		expect(withoutQuestion.next).toMatchObject({
			owner: "session",
			verb: "fix",
		});
	});

	test("a design phase without PRs is done when its file says so", () => {
		expect(
			phaseStatus(phase(2, { fileStatus: "completed" }), [], done).progress,
		).toBe("done");
	});

	test("an unconfirmed suggestion does not count for the phase", () => {
		const suggestion = pullRequestStatus(
			{ ...pr(77, [3]), confirmed: false },
			evidence([]),
		);
		expect(
			phaseStatus(phase(3, { fileStatus: "completed" }), [suggestion], done)
				.progress,
		).toBe("done");
	});
});

test("a read that is no longer refreshed shows results as last seen and nothing as running", () => {
	const fresh: CheckEvidence = {
		attempts: [attempt("passed", HEAD, "2026-12-12T10:00:00Z")],
		live: [
			{
				label: "PR #503",
				branch: "branch-503",
				commit: HEAD,
				state: "running",
				computer: "Testserver",
				reachable: true,
				measuredAt: "2026-12-12T10:00:00Z",
			},
		],
	};
	expect(agedCheckEvidence(fresh, 1_000, 20_000)).toBe(fresh);
	const aged = agedCheckEvidence(fresh, 1_000, 120_000);
	expect(aged.live).toEqual([]);
	expect(pullRequestStatus(pr(503, [13]), aged).lastSeen).toBe(1_000);
});
