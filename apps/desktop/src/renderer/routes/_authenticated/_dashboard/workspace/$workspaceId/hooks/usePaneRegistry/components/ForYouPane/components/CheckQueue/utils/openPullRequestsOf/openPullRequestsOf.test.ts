import { describe, expect, test } from "bun:test";
import type { PullRequestStatus } from "../../../../utils/phaseStatus";
import { openPullRequestsOf } from "./openPullRequestsOf";

const pr = (
	number: number,
	over: Partial<PullRequestStatus> = {},
): PullRequestStatus => ({
	number,
	repo: "acme/shop",
	url: null,
	title: null,
	head: null,
	phases: [1],
	confirmed: true,
	stage: "open",
	checks: "passed",
	failures: [],
	lastSeen: null,
	history: [],
	...over,
});

describe("openPullRequestsOf", () => {
	test("a PR that two plans name shows once, under the first plan", () => {
		const shared = pr(12);
		const open = openPullRequestsOf([
			{ plan: { key: "a", title: "Checkout" }, pullRequests: [shared] },
			{ plan: { key: "b", title: "Invoices" }, pullRequests: [shared, pr(13)] },
		]);
		expect(open.map((item) => [item.pr.number, item.planKey])).toEqual([
			[12, "a"],
			[13, "b"],
		]);
	});

	test("a merged or closed PR is not open", () => {
		const open = openPullRequestsOf([
			{
				plan: { key: "a", title: "Checkout" },
				pullRequests: [
					pr(1, { stage: "merged" }),
					pr(2, { stage: "closed" }),
					pr(3, { stage: "draft" }),
				],
			},
		]);
		expect(open.map((item) => item.pr.number)).toEqual([3]);
	});

	test("the same number in two repositories is two PRs", () => {
		const open = openPullRequestsOf([
			{
				plan: { key: "a", title: null },
				pullRequests: [pr(7), pr(7, { repo: "acme/site" })],
			},
		]);
		expect(open).toHaveLength(2);
	});
});
