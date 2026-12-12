import { stat } from "node:fs/promises";
import { join } from "node:path";
import { actionsFilePath, readActions } from "../session-actions/actions-file";
import { resolveCommonGitDir } from "../session-actions/resolve-common-git-dir";
import { readAllTerminalProgress } from "../session-progress/terminal-progress-file";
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
import { locatePlan, readLocationRefs } from "./plan-location";
import {
	readPlanFilesAtCommit,
	resolveCommitSha,
	resolvePlansRef,
} from "./read-plans-from-ref";
import {
	changedPlanFolders,
	readPlanFilesFromWorktree,
} from "./read-plans-from-worktree";
import { isBranchUntouched, isHeadInRef } from "./run-git";

export interface PlanProgressSource {
	repoPath: string;
	worktrees: {
		id: string;
		name: string;
		branch: string;
		worktreePath: string;
	}[];
}

export interface PlanProgress {
	asOf: { ref: string; sha: string; fetchedAt: number | null } | null;
	plans: ProgressPlan[];
}

const CONCURRENT_WORKTREES = 8;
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

/** A workspace whose branch was just made from the base is in it, but none of its work is. */
async function isMergedInto(
	worktreePath: string,
	ref: string,
): Promise<boolean | null> {
	const inRef = await isHeadInRef(worktreePath, ref);
	if (inRef !== true) return inRef;
	return !(await isBranchUntouched(worktreePath));
}

async function readWorktree(
	workspace: { id: string; name: string; branch: string; worktreePath: string },
	ref: string | null,
	byTitle: Map<string, string>,
): Promise<WorktreePlans> {
	const gitDir = await resolveGitDir(workspace.worktreePath);
	const [status, terminals] = gitDir
		? await Promise.all([
				readStatusFiles(gitDir),
				readAllTerminalProgress(gitDir),
			])
		: [{}, []];
	const session =
		status.session && !status.session.unreadable
			? status.session.value
			: undefined;
	const folders = await changedPlanFolders(workspace.worktreePath, ref);
	for (const named of [session?.plan, ...terminals.map((item) => item.plan)]) {
		const key = named ? byTitle.get(named.trim().toLowerCase()) : undefined;
		if (key) folders.add(key);
	}
	const files = await readPlanFilesFromWorktree(
		workspace.worktreePath,
		folders,
	);
	return {
		workspaceId: workspace.id,
		name: workspace.name || workspace.branch,
		branch: workspace.branch,
		mergedIntoBase: ref
			? await isMergedInto(workspace.worktreePath, ref)
			: null,
		plans: buildPlansFromFiles(files),
		session: session
			? { plan: session.plan ?? null, phase: session.phase?.current ?? null }
			: undefined,
		terminals: terminals.flatMap((terminal) =>
			terminal.agent
				? [
						{
							terminalId: terminal.terminalId,
							agent: terminal.agent,
							plan: terminal.plan,
							phase: terminal.phase?.current ?? null,
						},
					]
				: [],
		),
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

/**
 * Plans of one repository: the base branch, then each worktree on top. Only
 * git and files, no database, so it can run in the worker pool.
 */
export async function readPlanProgress({
	repoPath,
	worktrees: live,
}: PlanProgressSource): Promise<PlanProgress> {
	const ref = await resolvePlansRef(repoPath).catch(() => null);
	const base = ref ? await basePlans(repoPath, ref).catch(() => null) : null;
	const basePlansMap = base?.plans ?? new Map<string, PlanRecord>();
	const worktrees = await readWorktrees(
		live,
		base ? ref : null,
		titleIndex(basePlansMap),
	);
	const merged = mergePlanSources(basePlansMap, worktrees);
	const withActions = await openActionPlans(repoPath);
	const kept = [...merged.values()].filter(
		(plan) =>
			withActions.has(plan.key) ||
			!isPlanFinished(plan) ||
			plan.workspaces.length > 0,
	);
	const refs = await readLocationRefs(repoPath, ref).catch(() => null);
	const branchOf = new Map(
		worktrees.map((worktree) => [worktree.workspaceId, worktree.branch]),
	);
	const now = Date.now();
	const plans = kept.map((plan) => {
		const workspaceBranches = (merged: boolean) =>
			plan.workspaces
				.filter((workspace) => (workspace.mergedIntoBase === true) === merged)
				.map((workspace) => branchOf.get(workspace.workspaceId));
		const branches = [
			...workspaceBranches(false),
			plan.branch,
			...workspaceBranches(true),
		].filter((branch): branch is string => Boolean(branch));
		const location = locatePlan(
			refs,
			[...new Set(branches)],
			plan.workspaces.some((workspace) => workspace.mergedIntoBase === true),
			now,
		);
		return { ...plan, location };
	});
	return {
		asOf:
			ref && base
				? { ref, sha: base.sha, fetchedAt: await fetchedAt(repoPath) }
				: null,
		plans: plans.sort((a, b) => b.key.localeCompare(a.key)),
	};
}
