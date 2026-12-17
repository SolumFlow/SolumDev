import { expect, test } from "bun:test";
import {
	createTestDb,
	PR_NUMBER,
	PROJECT_ID,
	REPO,
	seedLinkedPullRequest,
	UNLINKED_PR_NUMBER,
} from "../pull-requests/shared/test-db";
import { attachPullRequestDetails } from "./attach-pull-request-details";
import { attachPullRequests, type ProgressPlan } from "./merge-plan-sources";

function plan(key: string, title: string): ProgressPlan {
	return {
		key,
		title,
		description: null,
		status: "in-progress",
		created: null,
		updated: null,
		branch: null,
		phases: [],
		sessions: [],
		suggestedSessions: [],
		workspaces: [],
		pullRequests: [],
	};
}

test("one PR for two phases is one PR, and a title two plans share links nothing", () => {
	const plans = new Map([
		["plate", plan("plate", "Plate")],
		["one", plan("one", "Offer")],
		["two", plan("two", "Offer")],
	]);
	attachPullRequests(plans, [
		{ plan: "plate", phases: [4], repo: "SolumFlow/x", number: 522 },
		{ plan: "Plate", phases: [8], repo: null, number: 522 },
		{ plan: "Offer", phases: [1], repo: null, number: 9 },
	]);
	expect(plans.get("plate")?.pullRequests).toEqual([
		{ number: 522, repo: "solumflow/x", phases: [4, 8] },
	]);
	expect(plans.get("one")?.pullRequests).toEqual([]);
	expect(plans.get("two")?.pullRequests).toEqual([]);
});

test("a linked PR gets the host's data; a plan workspace's own PR is only a suggestion", () => {
	const db = createTestDb();
	seedLinkedPullRequest(db);
	const result = attachPullRequestDetails(db, PROJECT_ID, "Octocat/Hello", {
		asOf: null,
		plans: [
			{
				...plan("plate", "Plate"),
				pullRequests: [
					{ number: UNLINKED_PR_NUMBER, repo: "octocat/hello", phases: [13] },
				],
				workspaces: [
					{
						workspaceId: "ws-newer",
						name: "newer",
						mergedIntoBase: false,
						link: "branch",
					},
				],
			},
		],
	});
	const prs = result.plans[0]?.pullRequests ?? [];
	expect(
		prs.map((item) => [
			item.number,
			item.confirmed,
			item.phases,
			item.detail !== null,
		]),
	).toEqual([
		[UNLINKED_PR_NUMBER, true, [13], true],
		[PR_NUMBER, false, [], true],
	]);
});

test("a PR linked to another repository, or to a named repository while the remote is unknown, gets no data", () => {
	const db = createTestDb();
	seedLinkedPullRequest(db);
	const progress = {
		asOf: null,
		plans: [
			{
				...plan("plate", "Plate"),
				pullRequests: [
					{ number: UNLINKED_PR_NUMBER, repo: "someone/fork", phases: [1] },
					{ number: PR_NUMBER, repo: null, phases: [2] },
				],
			},
		],
	};
	const live = `${REPO.owner}/${REPO.name}`;
	const known = attachPullRequestDetails(db, PROJECT_ID, live, progress);
	expect(
		known.plans[0]?.pullRequests.map((item) => [
			item.number,
			item.repo,
			item.detail !== null,
		]),
	).toEqual([
		[UNLINKED_PR_NUMBER, "someone/fork", false],
		[PR_NUMBER, live, true],
	]);
	const unknown = attachPullRequestDetails(db, PROJECT_ID, null, progress);
	expect(
		unknown.plans[0]?.pullRequests.map((item) => item.detail !== null),
	).toEqual([false, true]);
});
