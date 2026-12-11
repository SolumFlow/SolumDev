import { stat } from "node:fs/promises";
import { join } from "node:path";
import { TRPCError } from "@trpc/server";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { projects, workspaces } from "../../../db/schema";
import type { HostServiceContext } from "../../../types";
import { queryProcedure, router } from "../../index";
import { actionsFilePath, readActions } from "../session-actions/actions-file";
import { resolveCommonGitDir } from "../session-actions/resolve-common-git-dir";
import {
	readStatusFiles,
	resolveGitDir,
} from "../session-status/read-status-files";
import { buildPlansFromFiles, type PlanRecord } from "./build-plans-from-files";
import {
	isPlanFinished,
	mergePlanSources,
	type ProgressPlan,
	type WorktreePlans,
} from "./merge-plan-sources";
import {
	readPlanFilesAtCommit,
	resolveCommitSha,
	resolvePlansRef,
} from "./read-plans-from-ref";
import {
	changedPlanFolders,
	readPlanFilesFromWorktree,
} from "./read-plans-from-worktree";

const CONCURRENT_WORKTREES = 8;
/** Younger than this, the last answer is given without new reads. */
const FRESH_MS = 5_000;
/** Older than this, the caller waits for new reads instead of the last answer. */
const STALE_MS = 60_000;
const MAX_CACHED_REFS = 20;

const baseCache = new Map<string, Map<string, PlanRecord>>();

async function basePlans(
	repoPath: string,
	ref: string,
): Promise<{ sha: string; plans: Map<string, PlanRecord> }> {
	const sha = await resolveCommitSha(repoPath, ref);
	const key = `${repoPath}\0${sha}`;
	const cached = baseCache.get(key);
	if (cached) return { sha, plans: cached };
	const plans = buildPlansFromFiles(await readPlanFilesAtCommit(repoPath, sha));
	baseCache.set(key, plans);
	while (baseCache.size > MAX_CACHED_REFS) {
		const oldest = baseCache.keys().next().value;
		if (oldest === undefined) break;
		baseCache.delete(oldest);
	}
	return { sha, plans };
}

function titleIndex(plans: Map<string, PlanRecord>): Map<string, string> {
	const byTitle = new Map<string, string>();
	for (const plan of plans.values())
		byTitle.set(plan.title.trim().toLowerCase(), plan.key);
	return byTitle;
}

async function readWorktree(
	workspace: { id: string; name: string; branch: string; worktreePath: string },
	ref: string | null,
	byTitle: Map<string, string>,
): Promise<WorktreePlans> {
	const gitDir = await resolveGitDir(workspace.worktreePath);
	const status = gitDir ? await readStatusFiles(gitDir) : {};
	const session =
		status.session && !status.session.unreadable
			? status.session.value
			: undefined;
	const folders = await changedPlanFolders(workspace.worktreePath, ref);
	const sessionPlan = session?.plan?.trim();
	if (sessionPlan) {
		const key = byTitle.get(sessionPlan.toLowerCase());
		if (key) folders.add(key);
	}
	const files = await readPlanFilesFromWorktree(
		workspace.worktreePath,
		folders,
	);
	return {
		workspaceId: workspace.id,
		name: workspace.name || workspace.branch,
		plans: buildPlansFromFiles(files),
		session: session
			? { plan: session.plan ?? null, phase: session.phase?.current ?? null }
			: undefined,
	};
}

async function readWorktrees(
	list: { id: string; name: string; branch: string; worktreePath: string }[],
	ref: string | null,
	byTitle: Map<string, string>,
): Promise<WorktreePlans[]> {
	const queue = [...list];
	const found: WorktreePlans[] = [];
	await Promise.all(
		Array.from(
			{ length: Math.min(CONCURRENT_WORKTREES, queue.length) },
			async () => {
				for (let next = queue.shift(); next; next = queue.shift()) {
					try {
						found.push(await readWorktree(next, ref, byTitle));
					} catch {
						// A worktree that is gone or unreadable adds nothing.
					}
				}
			},
		),
	);
	const order = new Map(list.map((item, index) => [item.id, index]));
	return found.sort(
		(a, b) => (order.get(a.workspaceId) ?? 0) - (order.get(b.workspaceId) ?? 0),
	);
}

async function openActionPlans(repoPath: string): Promise<Set<string>> {
	const commonDir = await resolveCommonGitDir(repoPath);
	if (!commonDir) return new Set();
	const actions = (await readActions(actionsFilePath(commonDir))) ?? [];
	return new Set(
		actions
			.filter((action) => action.status === "open" && action.plan)
			.map((action) => action.plan as string),
	);
}

async function fetchedAt(repoPath: string): Promise<number | null> {
	const commonDir = await resolveCommonGitDir(repoPath);
	if (!commonDir) return null;
	const info = await stat(join(commonDir, "FETCH_HEAD")).catch(() => null);
	return info ? Math.round(info.mtimeMs) : null;
}

export async function listPlanProgress(
	ctx: Pick<HostServiceContext, "db">,
	projectId: string,
): Promise<{
	asOf: { ref: string; sha: string; fetchedAt: number | null } | null;
	plans: ProgressPlan[];
}> {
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
	const ref = await resolvePlansRef(project.repoPath).catch(() => null);
	const base = ref
		? await basePlans(project.repoPath, ref).catch(() => null)
		: null;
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
	const basePlansMap = base?.plans ?? new Map<string, PlanRecord>();
	const worktrees = await readWorktrees(
		live,
		base ? ref : null,
		titleIndex(basePlansMap),
	);
	const merged = mergePlanSources(basePlansMap, worktrees);
	const withActions = await openActionPlans(project.repoPath);
	const plans = [...merged.values()].filter(
		(plan) => withActions.has(plan.key) || !isPlanFinished(plan),
	);
	return {
		asOf:
			ref && base
				? { ref, sha: base.sha, fetchedAt: await fetchedAt(project.repoPath) }
				: null,
		plans: plans.sort((a, b) => b.key.localeCompare(a.key)),
	};
}

type PlanProgress = Awaited<ReturnType<typeof listPlanProgress>>;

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

export const planProgressRouter = router({
	/** Plans of a project that are not finished, read from the plan files themselves. */
	list: queryProcedure
		.meta({ timeoutMs: 60_000 })
		.input(z.object({ projectId: z.string().min(1) }))
		.query(({ ctx, input }) => cachedPlanProgress(ctx, input.projectId)),
});
