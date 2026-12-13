import type { PullRequestStatus } from "../../../../utils/phaseStatus";

interface PlanWithPullRequests {
	plan: { key: string; title: string | null };
	pullRequests: readonly PullRequestStatus[];
}

export interface PlanPullRequest {
	pr: PullRequestStatus;
	planKey: string;
	planTitle: string | null;
}

/** Each open PR of the plans once, under the first plan that names it. */
export function openPullRequestsOf(
	plans: readonly PlanWithPullRequests[],
): PlanPullRequest[] {
	const seen = new Set<string>();
	return plans.flatMap(({ plan, pullRequests }) =>
		pullRequests.flatMap((pr) => {
			if (pr.stage === "merged" || pr.stage === "closed") return [];
			const key = `${pr.repo ?? ""}#${pr.number}`;
			if (seen.has(key)) return [];
			seen.add(key);
			return [{ pr, planKey: plan.key, planTitle: plan.title }];
		}),
	);
}
