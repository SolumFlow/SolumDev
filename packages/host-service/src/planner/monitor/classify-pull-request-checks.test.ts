import { describe, expect, test } from "bun:test";
import { classifyPullRequestCheck } from "./classify-pull-request-checks";
import { DEFAULT_STUCK_THRESHOLDS } from "./stuck-thresholds";

const NOW = Date.parse("2026-12-13T14:00:00Z");
const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();
const verdictOf = (pr: Parameters<typeof classifyPullRequestCheck>[0]) =>
	classifyPullRequestCheck(pr, DEFAULT_STUCK_THRESHOLDS, NOW).verdict;

describe("classify pull request checks", () => {
	test("waiting for GitHub becomes stuck after 20 minutes without a runner", () => {
		expect(verdictOf({ state: "waiting-github", stateSince: ago(19) })).toBe(
			"waiting-github",
		);
		expect(verdictOf({ state: "waiting-github", stateSince: ago(21) })).toBe(
			"stuck-no-runner",
		);
	});

	test("the server queue has its own limit of 45 minutes", () => {
		expect(
			verdictOf({ state: "waiting-server-queue", stateSince: ago(30) }),
		).toBe("waiting-server-queue");
		expect(
			verdictOf({ state: "waiting-server-queue", stateSince: ago(46) }),
		).toBe("stuck-in-queue");
	});

	test("a running check without progress for 15 minutes is stuck only when its process is not active", () => {
		const quiet = {
			state: "running" as const,
			stateSince: ago(60),
			lastProgressAt: ago(20),
		};
		expect(verdictOf({ ...quiet, processActive: false })).toBe(
			"stuck-no-progress",
		);
		expect(verdictOf({ ...quiet, processActive: null })).toBe(
			"stuck-no-progress",
		);
		expect(verdictOf({ ...quiet, processActive: true })).toBe("running");
		expect(
			verdictOf({ ...quiet, lastProgressAt: ago(5), processActive: false }),
		).toBe("running");
	});

	test("failed, passed and cancelled keep their own state, and an unknown start is never stuck", () => {
		expect(verdictOf({ state: "failed", stateSince: ago(200) })).toBe("failed");
		expect(verdictOf({ state: "passed", stateSince: null })).toBe("passed");
		expect(verdictOf({ state: "cancelled", stateSince: null })).toBe(
			"cancelled",
		);
		expect(verdictOf({ state: "waiting-github", stateSince: null })).toBe(
			"waiting-github",
		);
	});
});
