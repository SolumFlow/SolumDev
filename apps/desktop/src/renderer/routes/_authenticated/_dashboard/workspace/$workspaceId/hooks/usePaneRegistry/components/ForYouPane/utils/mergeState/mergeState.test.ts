import { describe, expect, test } from "bun:test";
import type { PullRequestStatus } from "../phaseStatus";
import { type MergeStateInput, mergeState } from "./mergeState";

const NOW = Date.parse("2026-12-12T15:10:00Z");

const pr: PullRequestStatus = {
	number: 531,
	repo: "SolumFlow/platform",
	url: null,
	title: null,
	head: "bbce8341aa",
	phases: [12],
	confirmed: true,
	stage: "open",
	checks: "passed",
	failures: [],
	lastSeen: null,
	history: [],
};

const yes = (name: "checks" | "review" | "no-rerun") => ({
	name,
	value: "yes" as const,
	reason: null,
});

const input = (overrides: Partial<MergeStateInput> = {}): MergeStateInput => ({
	pr,
	round: {
		roundAt: "2026-12-12T15:00:00Z",
		nextRoundAt: "2026-12-12T15:30:00Z",
		pullRequests: [
			{
				number: 531,
				repo: "SolumFlow/platform",
				head: "bbce834",
				conditions: [yes("checks"), yes("review"), yes("no-rerun")],
				conflict: null,
				measuredAt: "2026-12-12T15:00:00Z",
			},
		],
	},
	requests: [],
	voormanAlive: true,
	now: NOW,
	...overrides,
});

describe("mergeState", () => {
	test("three yeses on the head the user sees offer a merge", () => {
		const state = mergeState(input());
		expect(state?.verdict.kind).toBe("ready");
		expect(state?.canMerge).toBe(true);
		expect(state?.nextRoundAt).toBe(Date.parse("2026-12-12T15:30:00Z"));
	});

	test("a review that does not cover the head gives its reason and no merge", () => {
		const round = input().round;
		const state = mergeState(
			input({
				round: round && {
					...round,
					pullRequests: [
						{
							...round.pullRequests[0],
							conditions: [
								yes("checks"),
								{
									name: "review",
									value: "no",
									reason: "the review covers bbce830, not the head",
								},
								yes("no-rerun"),
							],
						},
					],
				},
			}),
		);
		expect(state?.verdict).toMatchObject({
			kind: "not-yet",
			firstReason: "the review covers bbce830, not the head",
		});
		expect(state?.canMerge).toBe(false);
	});

	test("a verdict on another head, or from an old round, is unknown", () => {
		expect(
			mergeState(input({ pr: { ...pr, head: "ccce8342" } }))?.verdict.kind,
		).toBe("unknown");
		expect(
			mergeState(input({ now: NOW + 2 * 60 * 60_000 }))?.verdict.kind,
		).toBe("unknown");
		expect(mergeState(input({ round: null }))?.canMerge).toBe(false);
	});

	test("a merge of several PRs reports each one; a refused one says why", () => {
		const state = mergeState(
			input({
				requests: [
					{
						id: "request-1",
						kind: "merge",
						target: { pr: 530 },
						more: [{ pr: 531 }],
						results: [
							{ pr: 530, status: "done" },
							{ pr: 531, status: "refused", answer: "the head changed" },
						],
						status: "done",
						requestedAt: NOW - 60_000,
					},
				],
			}),
		);
		expect(state?.progress).toEqual({
			kind: "refused",
			answer: "the head changed",
		});
		expect(state?.canMerge).toBe(true);
		const asked = mergeState(
			input({
				requests: [
					{
						id: "request-2",
						kind: "merge",
						target: { pr: 531 },
						status: "open",
						requestedAt: NOW - 5_000,
					},
				],
			}),
		);
		expect(asked?.progress).toEqual({ kind: "asked", at: NOW - 5_000 });
		expect(asked?.canMerge).toBe(false);
	});

	test("without a voorman there is no merge, and a merged PR shows nothing", () => {
		expect(mergeState(input({ voormanAlive: false }))?.canMerge).toBe(false);
		expect(mergeState(input({ pr: { ...pr, stage: "merged" } }))).toBeNull();
	});
	test("a merge request for another head, or an old one, no longer blocks merging", () => {
		const request = (head: string, requestedAt: number) => ({
			id: "request-9",
			kind: "merge" as const,
			target: { pr: 531, head },
			status: "taken" as const,
			requestedAt,
		});
		expect(
			mergeState(input({ requests: [request("bbce834", NOW - 60_000)] }))
				?.progress.kind,
		).toBe("merging");
		const otherHead = mergeState(
			input({ requests: [request("0000000", NOW - 60_000)] }),
		);
		expect(otherHead?.progress.kind).toBe("idle");
		expect(otherHead?.canMerge).toBe(true);
		expect(
			mergeState(
				input({ requests: [request("bbce834", NOW - 2 * 60 * 60_000)] }),
			)?.canMerge,
		).toBe(true);
	});
});
