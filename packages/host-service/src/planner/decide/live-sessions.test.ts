import { describe, expect, test } from "bun:test";
import {
	countLivePerPlan,
	countsAsOwn,
	liveSessions,
	type SessionReport,
} from "./live-sessions";

const report = (patch: Partial<SessionReport>): SessionReport => ({
	projectId: "crm-test",
	planId: "P",
	phaseId: "F1",
	state: "working",
	agentAlive: true,
	owner: "auto",
	...patch,
});

describe("live sessions", () => {
	test("a session that is done does not count", () => {
		expect(liveSessions([report({ state: "done" })])).toEqual([]);
	});

	test("a dead agent start does not count", () => {
		expect(liveSessions([report({ agentAlive: false })])).toEqual([]);
	});

	test("a report without a plan does not count", () => {
		expect(liveSessions([report({ planId: null })])).toEqual([]);
	});

	test("a manual session counts for the plan but not as the planner's own", () => {
		const live = liveSessions([
			report({ owner: "manual", phaseId: "F1" }),
			report({ owner: "auto", phaseId: "F2" }),
		]);
		expect(countLivePerPlan(live).get("crm-test/P")).toBe(2);
		expect(live.filter((s) => countsAsOwn(s.owner))).toHaveLength(1);
	});

	test("two sessions on one phase count as one live phase", () => {
		const live = liveSessions([report({}), report({ terminalId: "t2" })]);
		expect(countLivePerPlan(live).get("crm-test/P")).toBe(1);
	});

	test("an unknown liveness counts as alive", () => {
		expect(liveSessions([report({ agentAlive: null })])).toHaveLength(1);
	});
});
