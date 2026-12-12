import { describe, expect, test } from "bun:test";
import type { CheckFailure, PullRequestStatus } from "../phaseStatus";
import { type RepairStateInput, repairState } from "./repairState";

const queueFailure: CheckFailure = {
	source: "queue",
	task: "ci:local",
	name: "test:unit",
	firstError: "expected 2, got 3",
	cause: null,
	commit: "bbce8341",
	at: 1,
	logId: "server-a:ci-1.log",
	url: null,
};

const redPr: PullRequestStatus = {
	number: 531,
	repo: "SolumFlow/platform",
	url: null,
	title: "Plate base",
	head: "bbce8341",
	phases: [7],
	confirmed: true,
	stage: "open",
	checks: "failed",
	failures: [queueFailure],
	lastSeen: null,
	history: [],
};

const input = (
	overrides: Partial<RepairStateInput> = {},
): RepairStateInput => ({
	pr: redPr,
	sessions: [],
	requests: [],
	retests: [],
	voormanAlive: true,
	canRetestLocally: true,
	...overrides,
});

describe("repairState", () => {
	test("a red PR offers a repair first and a retest of the failed check", () => {
		expect(repairState(input())).toEqual({
			repair: { kind: "offer" },
			retest: {
				kind: "queue",
				replaces: "server-a:ci-1.log",
				task: "ci:local",
				commit: "bbce8341",
				newHead: false,
			},
			retestProgress: { kind: "idle" },
			primary: "repair",
		});
	});

	test("without a voorman the repair is off and the retest still runs through the queue", () => {
		const state = repairState(input({ voormanAlive: false }));
		expect(state?.repair).toEqual({ kind: "no-voorman" });
		expect(state?.primary).toBe("retest");
	});

	test("a session that reports fixing this PR shows as repairing, with no buttons", () => {
		const state = repairState(
			input({
				sessions: [
					{
						workspaceId: "ws-1",
						terminalId: "t-1",
						name: "plate-fix",
						state: "fixing",
						ref: { kind: "pr", id: "#531" },
						step: "reads the failing test",
					},
				],
			}),
		);
		expect(state?.repair).toEqual({
			kind: "repairing",
			session: {
				workspaceId: "ws-1",
				terminalId: "t-1",
				name: "plate-fix",
				step: "reads the failing test",
			},
		});
		expect(state?.primary).toBeNull();
	});

	test("after the repair the new head is tested again, and only on purpose", () => {
		const repaired = repairState(
			input({
				pr: {
					...redPr,
					head: "ccce8342",
					checks: "missing",
					failures: [],
					history: [
						{
							label: "ci",
							task: "ci:local",
							logId: "server-a:ci-1.log",
							outcome: "failed",
							commit: "bbce8341",
							at: 1,
							failedStep: "test:unit",
						},
					],
				},
				requests: [
					{
						id: "request-1",
						kind: "repair",
						target: { pr: 531 },
						status: "done",
						requestedAt: 1,
					},
				],
			}),
		);
		expect(repaired?.repair.kind).toBe("repaired");
		expect(repaired?.retest).toEqual({
			kind: "queue",
			replaces: "server-a:ci-1.log",
			task: "ci:local",
			commit: "ccce8342",
			newHead: true,
		});
		expect(repaired?.primary).toBe("retest");
	});

	test("a GitHub failure is retested through the voorman, and an open request shows as asked", () => {
		const githubPr: PullRequestStatus = {
			...redPr,
			failures: [
				{ ...queueFailure, source: "github", task: null, logId: null },
			],
		};
		const state = repairState(
			input({
				pr: githubPr,
				requests: [
					{
						id: "request-2",
						kind: "retest",
						target: { pr: 531, head: "bbce834" },
						status: "open",
						requestedAt: 5,
					},
				],
			}),
		);
		expect(state?.retest).toEqual({ kind: "voorman", head: "bbce8341" });
		expect(state?.retestProgress).toEqual({ kind: "asked", at: 5 });
	});

	test("an accepted retest shows as requested; a green PR without a repair shows nothing", () => {
		const state = repairState(
			input({
				retests: [
					{
						requestId: "request-3",
						task: "ci:local",
						commit: "bbce834",
						replaces: "server-a:ci-1.log",
						at: 9,
						status: "accepted",
						message: null,
					},
				],
			}),
		);
		expect(state?.retestProgress).toEqual({ kind: "requested", at: 9 });
		expect(
			repairState(input({ pr: { ...redPr, checks: "passed", failures: [] } })),
		).toBeNull();
	});
	test("a finished repair gives way to a new result: merge when green, a new repair when red again", () => {
		const done = {
			id: "request-1",
			kind: "repair" as const,
			target: { pr: 531, head: "bbce8341" },
			status: "done" as const,
			requestedAt: 1,
		};
		const green = {
			...redPr,
			head: "ccce8342",
			checks: "passed" as const,
			failures: [],
		};
		expect(repairState(input({ pr: green, requests: [done] }))).toBeNull();
		const redAgain = { ...redPr, head: "ccce8342" };
		expect(
			repairState(input({ pr: redAgain, requests: [done] }))?.repair.kind,
		).toBe("offer");
		expect(repairState(input({ requests: [done] }))?.repair.kind).toBe(
			"repaired",
		);
	});

	test("a session that still repairs wins over an earlier one that finished", () => {
		const session = (state: string, terminalId: string) => ({
			workspaceId: "ws",
			terminalId,
			name: terminalId,
			state,
			ref: { kind: "pr", id: "#531" },
			step: null,
		});
		const state = repairState(
			input({ sessions: [session("done", "old"), session("fixing", "new")] }),
		);
		expect(state?.repair).toMatchObject({
			kind: "repairing",
			session: { terminalId: "new" },
		});
	});
});
