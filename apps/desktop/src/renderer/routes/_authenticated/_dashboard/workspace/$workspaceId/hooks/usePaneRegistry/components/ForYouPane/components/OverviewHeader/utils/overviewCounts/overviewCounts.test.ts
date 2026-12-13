import { describe, expect, it } from "bun:test";
import { overviewCounts } from "./overviewCounts";

const pr = (
	number: number,
	checks: "running" | "queued" | "failed" | "passed",
) => ({
	number,
	repo: "acme/app",
	checks,
});

describe("overviewCounts", () => {
	it("counts a PR once, also when two plans list it", () => {
		const counts = overviewCounts(
			{
				waitingCount: 2,
				plans: [
					{ pullRequests: [pr(1, "running"), pr(2, "queued")] },
					{
						pullRequests: [pr(1, "running"), pr(3, "failed"), pr(4, "passed")],
					},
				],
			},
			[],
		);
		expect(counts).toEqual({
			waiting: 2,
			working: 0,
			running: 1,
			queued: 1,
			red: 1,
		});
	});

	it("counts working sessions but not the voorman", () => {
		const working = { agentStatus: "working" as const, activity: null };
		const voorman = {
			agentStatus: "working" as const,
			activity: { isVoorman: true } as never,
		};
		const idle = { agentStatus: "idle" as const, activity: null };
		expect(
			overviewCounts({ waitingCount: 0, plans: [] }, [working, voorman, idle])
				.working,
		).toBe(1);
	});
});
