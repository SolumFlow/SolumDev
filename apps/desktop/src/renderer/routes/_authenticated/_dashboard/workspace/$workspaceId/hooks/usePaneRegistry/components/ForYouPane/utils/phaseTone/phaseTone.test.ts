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
): ModelPhase {
	return { n: 1, title: "One", state, sessionName: null, status };
}

const withPr = (item: PullRequestStatus): PhaseStatus => ({
	progress: "review",
	signals: [{ kind: "pull-request", pr: item }],
	next: { owner: "nobody", signal: null, verb: "wait" },
});

test("yellow only for a working agent; a started but quiet phase is grey", () => {
	expect(phaseTone(phase(quietPhaseStatus("started")), true)).toBe("working");
	expect(phaseTone(phase(quietPhaseStatus("started")), false)).toBe("quiet");
});

test("a red check is red even while an agent works; your task is orange first", () => {
	const red = withPr(pr({ checks: "failed" }));
	expect(phaseTone(phase(red), true)).toBe("failed");
	expect(phaseTone(phase(red, "you"), true)).toBe("you");
});

test("a check in the queue is blue, a green open PR waits for its merge", () => {
	expect(phaseTone(phase(withPr(pr({ checks: "queued" }))), false)).toBe(
		"check",
	);
	expect(
		phaseTone(
			phase({
				...withPr(pr({ checks: "passed" })),
				progress: "ready-to-merge",
			}),
			false,
		),
	).toBe("merge");
	expect(phaseTone(phase(quietPhaseStatus("done"), "done"), false)).toBe(
		"done",
	);
});
