import { expect, test } from "bun:test";
import type { ModelPhase } from "../../../../utils/buildForYouModel";
import {
	type PhaseStatus,
	quietPhaseStatus,
} from "../../../../utils/phaseStatus";
import { planNowPhase } from "./planNowPhase";

function phase(
	n: number,
	status: PhaseStatus,
	extra: Partial<ModelPhase> = {},
): ModelPhase {
	return {
		n,
		title: `Phase ${n}`,
		state: "later",
		sessionName: null,
		sessionWorking: false,
		status,
		...extra,
	};
}

const quiet = quietPhaseStatus("todo");
const done = quietPhaseStatus("done");

test("no phase needs the eye when everything is done or quiet", () => {
	expect(planNowPhase([phase(1, done), phase(2, quiet)])).toBeNull();
});

test("your phase comes before a working one, whatever the order", () => {
	const phases = [
		phase(3, quietPhaseStatus("started"), {
			state: "running",
			sessionName: "export",
			sessionWorking: true,
		}),
		phase(5, quiet, { state: "you" }),
		phase(4, quiet, { state: "you" }),
	];
	expect(planNowPhase(phases)).toEqual({ n: 4, tone: "you" });
});

test("a working phase shows when nothing waits on you", () => {
	expect(
		planNowPhase([
			phase(1, done),
			phase(2, quietPhaseStatus("started"), {
				state: "running",
				sessionName: "export",
				sessionWorking: true,
			}),
		]),
	).toEqual({ n: 2, tone: "working" });
});

test("a phase whose session stands still is idle, never working", () => {
	const idle = phase(2, quietPhaseStatus("started"), {
		state: "running",
		sessionName: "export",
	});
	expect(planNowPhase([phase(1, done), idle])).toEqual({ n: 2, tone: "idle" });
	const working = phase(3, quietPhaseStatus("started"), {
		state: "running",
		sessionName: "import",
		sessionWorking: true,
	});
	expect(planNowPhase([idle, working])).toEqual({ n: 3, tone: "working" });
});
