import { expect, test } from "bun:test";
import type { ModelPhase } from "../buildForYouModel";
import {
	type PhaseStatus,
	type PullRequestStatus,
	quietPhaseStatus,
} from "../phaseStatus";
import { phaseTone } from "./phaseTone";

const pr = (extra: Partial<PullRequestStatus>): PullRequestStatus => ({
	number: 1,
	repo: null,
	url: null,
	title: null,
	head: null,
	phases: [1],
	confirmed: true,
	stage: "open",
	checks: "missing",
	failures: [],
	lastSeen: null,
	history: [],
	...extra,
});

function phase(
	status: PhaseStatus,
	state: ModelPhase["state"] = "running",
	session: "working" | "idle" | "none" = "none",
): ModelPhase {
	return {
		n: 1,
		title: "One",
		state,
		sessionName: session === "none" ? null : "export",
		sessionWorking: session === "working",
		status,
	};
}

const withPr = (item: PullRequestStatus): PhaseStatus => ({
	progress: "review",
	signals: [{ kind: "pull-request", pr: item }],
	next: { owner: "nobody", signal: null, verb: "wait" },
});

test("yellow only for an agent that works now; a started phase without a session is grey", () => {
	const started = quietPhaseStatus("started");
	expect(phaseTone(phase(started, "running", "working"))).toBe("working");
	expect(phaseTone(phase(started))).toBe("quiet");
});

test("a session that named the phase but stands still is idle, not working", () => {
	expect(phaseTone(phase(quietPhaseStatus("started"), "running", "idle"))).toBe(
		"idle",
	);
	expect(
		phaseTone(phase(withPr(pr({ checks: "queued" })), "running", "idle")),
	).toBe("check");
});

test("a red check is red even while an agent works; your task is orange first", () => {
	const red = withPr(pr({ checks: "failed" }));
	expect(phaseTone(phase(red, "running", "working"))).toBe("failed");
	expect(phaseTone(phase(red, "you", "working"))).toBe("you");
});

test("a check in the queue is blue, a green open PR waits for its merge", () => {
	expect(phaseTone(phase(withPr(pr({ checks: "queued" }))))).toBe("check");
	expect(
		phaseTone(
			phase({
				...withPr(pr({ checks: "passed" })),
				progress: "ready-to-merge",
			}),
		),
	).toBe("merge");
	expect(phaseTone(phase(quietPhaseStatus("done"), "done"))).toBe("done");
});
