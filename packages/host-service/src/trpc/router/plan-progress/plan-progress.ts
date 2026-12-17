import { TRPCError } from "@trpc/server";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { projects, workspaces } from "../../../db/schema";
import type { HostServiceContext } from "../../../types";
import { getHostWorkerPool } from "../../../workers/host-worker-pool";
import { gitPlanProgressTask } from "../../../workers/tasks/git";
import { queryProcedure, router } from "../../index";
import { resolveCommonGitDir } from "../session-actions/resolve-common-git-dir";
import {
	planLinksPath,
	readPlanLinks,
} from "../session-progress/plan-links-file";
import { resolveGithubRepo } from "../workspace-creation/shared/project-helpers";
import { attachPullRequestDetails } from "./attach-pull-request-details";
import { attachPullRequests, type ProgressPlan } from "./merge-plan-sources";
import type { PlanProgress } from "./read-plan-progress";

/** Younger than this, the last answer is given without new reads. */
const FRESH_MS = 5_000;
/** Older than this, the caller waits for new reads instead of the last answer. */
const STALE_MS = 60_000;
const READ_TIMEOUT_MS = 55_000;

export async function listPlanProgress(
	ctx: Pick<HostServiceContext, "db">,
	projectId: string,
): Promise<PlanProgress> {
	const project = ctx.db
		.select({ repoPath: projects.repoPath })
		.from(projects)
		.where(eq(projects.id, projectId))
		.get();
	if (!project) {
		throw new TRPCError({
			code: "NOT_FOUND",
			message: `Project not found: ${projectId}`,
		});
	}
	const live = ctx.db
		.select({
			id: workspaces.id,
			name: workspaces.name,
			branch: workspaces.branch,
			worktreePath: workspaces.worktreePath,
		})
		.from(workspaces)
		.where(
			and(eq(workspaces.projectId, projectId), isNull(workspaces.archivedAt)),
		)
		.all();
	return getHostWorkerPool().run(
		gitPlanProgressTask,
		{ repoPath: project.repoPath, worktrees: live },
		{ timeoutMs: READ_TIMEOUT_MS },
	);
}

const resultCache = new Map<
	string,
	{ at: number; value: PlanProgress; refreshing?: Promise<PlanProgress> }
>();

/**
 * Reading 30 worktrees takes seconds, so a recent answer is given at once
 * and refreshed in the background; the next poll gets the new reads.
 */
export function cachedPlanProgress(
	ctx: Pick<HostServiceContext, "db">,
	projectId: string,
	now: () => number = Date.now,
): Promise<PlanProgress> {
	const cached = resultCache.get(projectId);
	const refresh = () => {
		if (cached?.refreshing) return cached.refreshing;
		const refreshing = listPlanProgress(ctx, projectId).then(
			(value) => {
				resultCache.set(projectId, { at: now(), value });
				return value;
			},
			(error) => {
				const entry = resultCache.get(projectId);
				if (entry) entry.refreshing = undefined;
				throw error;
			},
		);
		if (cached) cached.refreshing = refreshing;
		return refreshing;
	};
	if (!cached || now() - cached.at > STALE_MS) return refresh();
	if (now() - cached.at > FRESH_MS) void refresh().catch(() => undefined);
	return Promise.resolve(cached.value);
}

/** The plan files changed: the next request reads them again. */
export function forgetPlanProgress(projectId: string): void {
	const cached = resultCache.get(projectId);
	if (cached && !cached.refreshing) resultCache.delete(projectId);
	else if (cached) cached.at = 0;
}

/** PR links change often and cost one small read, so they are read fresh, past the cache. */
async function withPlanLinks(
	ctx: Pick<HostServiceContext, "db">,
	projectId: string,
	progress: PlanProgress,
): Promise<PlanProgress> {
	const project = ctx.db
		.select({ repoPath: projects.repoPath })
		.from(projects)
		.where(eq(projects.id, projectId))
		.get();
	const commonDir = project
		? await resolveCommonGitDir(project.repoPath)
		: null;
	if (!commonDir) return progress;
	const links = await readPlanLinks(planLinksPath(commonDir));
	const plans = new Map<string, ProgressPlan>(
		progress.plans.map((plan) => [plan.key, { ...plan, pullRequests: [] }]),
	);
	attachPullRequests(plans, links);
	return { ...progress, plans: [...plans.values()] };
}

export const planProgressRouter = router({
	/** Plans of a project that are not finished, read from the plan files themselves. */
	list: queryProcedure
		.meta({ timeoutMs: 60_000 })
		.input(z.object({ projectId: z.string().min(1) }))
		.query(({ ctx, input }) => {
			ctx.statusFileWatcher?.touch(input.projectId);
			return cachedPlanProgress(ctx, input.projectId)
				.then((progress) => withPlanLinks(ctx, input.projectId, progress))
				.then(async (progress) => {
					const repo = await resolveGithubRepo(ctx, input.projectId).catch(
						() => null,
					);
					return attachPullRequestDetails(
						ctx.db,
						input.projectId,
						repo ? `${repo.owner}/${repo.name}` : null,
						progress,
					);
				});
		}),
});
