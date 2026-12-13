import { expect, test } from "bun:test";
import type { ModelPhase } from "../buildForYouModel";
import type { MergeState } from "../mergeState";
import {
	type PhaseStatus,
	type PullRequestStatus,
	quietPhaseStatus,
} from "../phaseStatus";
import type { RepairState } from "../repairState";
import { movingPhases, phaseMove } from "./phaseMove";

const pr = (extra: Partial<PullRequestStatus>): PullRequestStatus => ({
	number: 7,
	repo: null,
	url: null,
	title: null,
	head: "abc",
	phases: [1],
	confirmed: true,
	stage: "open",
	checks: "missing",
	failures: [],
	lastSeen: null,
	history: [],
	...extra,
});

const phase = (
	status: PhaseStatus,
	n = 1,
	state: ModelPhase["state"] = "running",
): ModelPhase => ({
	n,
	title: `Phase ${n}`,
	state,
	sessionName: null,
	sessionWorking: false,
	status,
});

const withPr = (item: PullRequestStatus): PhaseStatus => ({
	progress: "review",
	signals: [{ kind: "pull-request", pr: item }],
	next: { owner: "nobody", signal: null, verb: "wait" },
});

const none = { repairOf: () => null, mergeOf: () => null };
const repairing = {
	repair: { kind: "repairing" },
} as unknown as RepairState;
const ready = {
	verdict: { kind: "ready", conditions: [] },
} as unknown as MergeState;

test("a red check is the phase's state, unless a session repairs it", () => {
	const red = phase(withPr(pr({ checks: "failed" })));
	expect(
		phaseMove({ phase: red, working: true, hasSession: true, ...none }).kind,
	).toBe("failed");
	expect(
		phaseMove({
			phase: red,
			working: true,
			hasSession: true,
			repairOf: () => repairing,
			mergeOf: () => null,
		}).kind,
	).toBe("repairing");
});

test("a green PR the voorman would merge is ready; without his verdict it waits", () => {
	const green = phase(withPr(pr({ checks: "passed" })));
	expect(
		phaseMove({
			phase: green,
			working: false,
			hasSession: false,
			repairOf: () => null,
			mergeOf: () => ready,
		}).kind,
	).toBe("ready-to-merge");
	expect(
		phaseMove({ phase: green, working: false, hasSession: false, ...none })
			.kind,
	).toBe("waits-for-merge");
	expect(
		phaseMove({
			phase: phase(withPr(pr({})), 1),
			working: false,
			hasSession: false,
			...none,
		}).kind,
	).toBe("unchecked-pr");
});

test("a phase without session or start has not started; one with a quiet session is quiet", () => {
	const todo = phase(quietPhaseStatus("todo"), 1, "later");
	expect(
		phaseMove({ phase: todo, working: false, hasSession: false, ...none }).kind,
	).toBe("not-started");
	expect(
		phaseMove({ phase: todo, working: false, hasSession: true, ...none }).kind,
	).toBe("quiet");
});

test("moving phases leave out done and not started, and put your task first", () => {
	const items = [
		{
			phase: phase(quietPhaseStatus("done"), 1),
			move: { kind: "done" as const, pr: null },
		},
		{
			phase: phase(quietPhaseStatus("started"), 2),
			move: { kind: "working" as const, pr: null },
		},
		{
			phase: phase(quietPhaseStatus("started"), 3),
			move: { kind: "you" as const, pr: null },
		},
		{
			phase: phase(quietPhaseStatus("todo"), 4),
			move: { kind: "not-started" as const, pr: null },
		},
	];
	expect(movingPhases(items).map((item) => item.phase.n)).toEqual([3, 2]);
});
