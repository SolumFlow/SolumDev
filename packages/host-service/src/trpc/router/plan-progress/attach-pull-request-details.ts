import type { PullRequestCheck } from "@superset/shared/pull-request";
import { and, eq, inArray } from "drizzle-orm";
import type { HostDb } from "../../../db";
import { pullRequests, workspaces } from "../../../db/schema";
import { parseChecksJson } from "../../../runtime/pull-requests/utils/pull-request-mappers/pull-request-mappers";
import type { PlanPullRequestRef, ProgressPlan } from "./merge-plan-sources";
import type { PlanProgress } from "./read-plan-progress";

/** A PR of a plan with what the host last read from GitHub. */
export interface PlanPullRequest extends PlanPullRequestRef {
	/** A session or the voorman linked it; else it is the PR of a plan workspace. */
	confirmed: boolean;
	/** Null when the host has not read this PR. */
	detail: {
		title: string;
		url: string;
		state: string;
		isDraft: boolean;
		headSha: string;
		headBranch: string;
		reviewDecision: string | null;
		checksStatus: string;
		checks: PullRequestCheck[];
		mergedAt: number | null;
		lastFetchedAt: number | null;
	} | null;
}

export type PlanWithPullRequests = Omit<ProgressPlan, "pullRequests"> & {
	pullRequests: PlanPullRequest[];
};

type PullRequestRow = typeof pullRequests.$inferSelect;

function detailOf(row: PullRequestRow): NonNullable<PlanPullRequest["detail"]> {
	return {
		title: row.title,
		url: row.url,
		state: row.state,
		isDraft: row.isDraft,
		headSha: row.headSha,
		headBranch: row.headBranch,
		reviewDecision: row.reviewDecision,
		checksStatus: row.checksStatus,
		checks: parseChecksJson(row.checksJson),
		mergedAt: row.mergedAt,
		lastFetchedAt: row.lastFetchedAt,
	};
}

/**
 * Adds the host's PR data to each plan's PRs, and the PRs of its own workspaces
 * as suggestions. `liveRepo` is the `owner/name` the project's git remote points
 * at now; a PR linked to another repository gets no data of this project.
 */
export function attachPullRequestDetails(
	db: HostDb,
	projectId: string,
	liveRepo: string | null,
	progress: PlanProgress,
): Omit<PlanProgress, "plans"> & { plans: PlanWithPullRequests[] } {
	const repo = liveRepo?.toLowerCase() ?? null;
	const rows = db
		.select()
		.from(pullRequests)
		.where(eq(pullRequests.projectId, projectId))
		.all();
	const ownIds = progress.plans.flatMap((plan) =>
		plan.workspaces
			.filter((workspace) => workspace.link !== "files")
			.map((workspace) => workspace.workspaceId),
	);
	const prOfWorkspace = new Map(
		ownIds.length === 0
			? []
			: db
					.select({
						id: workspaces.id,
						pullRequestId: workspaces.pullRequestId,
					})
					.from(workspaces)
					.where(
						and(
							eq(workspaces.projectId, projectId),
							inArray(workspaces.id, ownIds),
						),
					)
					.all()
					.map((row) => [row.id, row.pullRequestId] as const),
	);
	const byId = new Map(rows.map((row) => [row.id, row]));
	const find = (ref: PlanPullRequestRef) =>
		ref.repo === null || ref.repo === repo
			? (rows.find((row) => row.prNumber === ref.number) ?? null)
			: null;
	return {
		...progress,
		plans: progress.plans.map((plan) => {
			const linked: PlanPullRequest[] = plan.pullRequests.map((ref) => {
				const row = find(ref);
				return {
					...ref,
					repo: ref.repo ?? (row ? repo : null),
					confirmed: true,
					detail: row ? detailOf(row) : null,
				};
			});
			const suggested: PlanPullRequest[] = [];
			for (const workspace of plan.workspaces) {
				if (workspace.link === "files") continue;
				const row = byId.get(prOfWorkspace.get(workspace.workspaceId) ?? "");
				if (!row) continue;
				const known = [...linked, ...suggested].some(
					(item) => item.number === row.prNumber && item.repo === repo,
				);
				if (known) continue;
				suggested.push({
					number: row.prNumber,
					repo,
					phases: [],
					confirmed: false,
					detail: detailOf(row),
				});
			}
			return { ...plan, pullRequests: [...linked, ...suggested] };
		}),
	};
}
