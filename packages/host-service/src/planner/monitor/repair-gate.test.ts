import { describe, expect, test } from "bun:test";
import {
	needsDecision,
	nextGateStep,
	type RepairAttempt,
	releasedTests,
} from "./repair-gate";

const H = (n: number) => String(n).repeat(40).slice(0, 40);
const tests = ["e2e/inbox.spec.ts", "e2e/agenda.spec.ts"];
const attempt = (patch: Partial<RepairAttempt>): RepairAttempt => ({
	attempt: 1,
	failedHeadSha: H(1),
	headSha: H(2),
	baseSha: H(9),
	probeTest: tests[0] ?? null,
	state: "probe",
	...patch,
});

describe("repair gate", () => {
	test("a new head after a failure starts one probe on that head and base; the rest waits", () => {
		const step = nextGateStep({
			attempts: [],
			check: { headSha: H(2), testedBaseSha: null, state: "waiting-github" },
			lastFailedHeadSha: H(1),
			baseSha: H(9),
			tests,
		});
		expect(step).toEqual({
			kind: "start-attempt",
			attempt: 1,
			failedHeadSha: H(1),
			headSha: H(2),
			baseSha: H(9),
			probeTest: tests[0] ?? null,
		});
		expect(releasedTests(attempt({}), tests)).toEqual({
			probeOnly: true,
			tests: [tests[0] ?? ""],
		});
		expect(releasedTests(attempt({ state: "passed" }), tests)).toEqual({
			probeOnly: false,
			tests,
		});
	});

	test("only a result on the attempt's own head and base counts", () => {
		const step = (testedBaseSha: string, state: "passed" | "failed") =>
			nextGateStep({
				attempts: [attempt({})],
				check: { headSha: H(2), testedBaseSha, state },
				lastFailedHeadSha: H(1),
				baseSha: H(9),
				tests,
			});
		expect(step(H(8), "passed")).toEqual({ kind: "none" });
		expect(step(H(9), "passed")).toEqual({
			kind: "finish-attempt",
			attempt: 1,
			state: "passed",
		});
	});

	test("a cancel is respected and is no failure", () => {
		const step = nextGateStep({
			attempts: [attempt({})],
			check: { headSha: H(2), testedBaseSha: null, state: "cancelled" },
			lastFailedHeadSha: H(1),
			baseSha: H(9),
			tests,
		});
		expect(step).toEqual({
			kind: "finish-attempt",
			attempt: 1,
			state: "cancelled",
		});
		expect(needsDecision([attempt({ state: "cancelled" })])).toBe(false);
		expect(releasedTests(attempt({ state: "cancelled" }), tests).tests).toEqual(
			[],
		);
	});

	test("after the second failed repair it asks one decision and starts nothing more", () => {
		const failedTwice = [
			attempt({ state: "failed" }),
			attempt({
				attempt: 2,
				failedHeadSha: H(2),
				headSha: H(3),
				state: "failed",
			}),
		];
		expect(needsDecision(failedTwice)).toBe(true);
		expect(
			nextGateStep({
				attempts: failedTwice,
				check: { headSha: H(4), testedBaseSha: null, state: "running" },
				lastFailedHeadSha: H(3),
				baseSha: H(9),
				tests,
			}),
		).toEqual({ kind: "none" });
	});
});
