import type { PlanPhase, PlanRecord } from "./build-plans-from-files";
import type { PlanLocation } from "./plan-location";

export interface PlanSession {
	workspaceId: string;
	name: string;
}

export interface PlanWorkspace {
	workspaceId: string;
	name: string;
	/** Whether the workspace's HEAD is in the base branch; `null` when unknown. */
	mergedIntoBase: boolean | null;
}

export interface ProgressPhase extends PlanPhase {
	session?: PlanSession;
}

export interface ProgressPlan extends Omit<PlanRecord, "phases"> {
	phases: ProgressPhase[];
	/** The workspace whose files were newer than the base branch, if any. */
	sourceWorkspaceId?: string;
	/** Workspaces whose session works on this plan. */
	sessions: PlanSession[];
	/** Workspaces that belong to this plan: by session, changed plan files or branch. */
	workspaces: PlanWorkspace[];
	/** Where the work is: its own branch, dev or main. Set when the plans are read. */
	location?: PlanLocation;
}

export interface WorktreePlans {
	workspaceId: string;
	name: string;
	branch?: string;
	mergedIntoBase?: boolean | null;
	plans: Map<string, PlanRecord>;
	/** From the session's status file. */
	session?: { plan?: string | null; phase?: number | null };
}

const STATUS_RANK: Record<string, number> = {
	unknown: 0,
	open: 1,
	pending: 1,
	"in-progress": 2,
	"in-review": 3,
	completed: 4,
	cancelled: 4,
	done: 4,
};

function rank(status: string): number {
	return STATUS_RANK[status] ?? 0;
}

/** A phase from a worktree wins when it got further: that is where the work is. */
function mergePhases(base: PlanPhase[], next: PlanPhase[]): PlanPhase[] {
	const byNumber = new Map(base.map((phase) => [phase.n, phase]));
	for (const phase of next) {
		const current = byNumber.get(phase.n);
		if (!current || rank(phase.status) >= rank(current.status)) {
			byNumber.set(phase.n, phase);
		}
	}
	return [...byNumber.values()].sort((a, b) => a.n - b.n);
}

function findPlanKey(
	plans: Map<string, ProgressPlan>,
	name: string,
): string | null {
	if (plans.has(name)) return name;
	const wanted = name.trim().toLowerCase();
	for (const plan of plans.values()) {
		if (plan.title.trim().toLowerCase() === wanted) return plan.key;
	}
	return null;
}

function sameBranch(planBranch: string | null, branch: string | undefined) {
	if (!planBranch || !branch) return false;
	return (
		planBranch === branch ||
		branch.endsWith(`/${planBranch}`) ||
		planBranch.endsWith(`/${branch}`)
	);
}

/** `ascensie/sol-3308-offerte` names issue `SOL-3308`. */
function issueOfBranch(branch: string | undefined): string | null {
	const name = branch?.split("/").pop() ?? "";
	return /^([a-z]+-\d+)(?:-|$)/i.exec(name)?.[1]?.toUpperCase() ?? null;
}

function onlyOne(keys: string[]): string | null {
	const unique = [...new Set(keys)];
	return unique.length === 1 ? (unique[0] ?? null) : null;
}

/**
 * The plan a worktree's session works on: by the name in its status file, or,
 * when that name matches no plan, by the one plan its branch or files point to.
 */
function sessionPlanKey(
	plans: Map<string, ProgressPlan>,
	worktree: WorktreePlans,
): string | null {
	const name = worktree.session?.plan?.trim();
	if (!name) return null;
	const named = findPlanKey(plans, name);
	if (named) return named;
	const all = [...plans.values()];
	const issue = issueOfBranch(worktree.branch);
	return (
		(issue
			? onlyOne(
					all
						.filter((plan) => plan.issue?.trim().toUpperCase() === issue)
						.map((plan) => plan.key),
				)
			: null) ??
		onlyOne([...worktree.plans.keys()].filter((key) => plans.has(key))) ??
		onlyOne(
			all
				.filter((plan) => sameBranch(plan.branch, worktree.branch))
				.map((plan) => plan.key),
		)
	);
}

/** The base branch's plans, overlaid with each worktree's newer files and its session. */
export function mergePlanSources(
	base: Map<string, PlanRecord>,
	worktrees: WorktreePlans[],
): Map<string, ProgressPlan> {
	const merged = new Map<string, ProgressPlan>();
	for (const [key, plan] of base)
		merged.set(key, { ...plan, sessions: [], workspaces: [] });
	for (const worktree of worktrees) {
		for (const [key, plan] of worktree.plans) {
			const current = merged.get(key);
			merged.set(key, {
				...(current ?? { sessions: [], workspaces: [] }),
				...plan,
				phases: mergePhases(current?.phases ?? [], plan.phases),
				sessions: current?.sessions ?? [],
				workspaces: current?.workspaces ?? [],
				sourceWorkspaceId: worktree.workspaceId,
			});
		}
	}
	const sessionKeys = new Map(
		worktrees.map((worktree) => [
			worktree.workspaceId,
			sessionPlanKey(merged, worktree),
		]),
	);
	for (const worktree of worktrees) {
		const key = sessionKeys.get(worktree.workspaceId);
		const plan = key ? merged.get(key) : undefined;
		if (!plan) continue;
		const session = { workspaceId: worktree.workspaceId, name: worktree.name };
		plan.sessions.push(session);
		const phase = plan.phases.find(
			(item) => item.n === worktree.session?.phase,
		);
		if (phase && !phase.session) {
			plan.phases = plan.phases.map((item) =>
				item === phase ? { ...item, session } : item,
			);
		}
	}
	for (const worktree of worktrees) {
		const sessionKey = sessionKeys.get(worktree.workspaceId) ?? null;
		for (const plan of merged.values()) {
			if (
				plan.key === sessionKey ||
				worktree.plans.has(plan.key) ||
				sameBranch(plan.branch, worktree.branch)
			) {
				plan.workspaces.push({
					workspaceId: worktree.workspaceId,
					name: worktree.name,
					mergedIntoBase: worktree.mergedIntoBase ?? null,
				});
			}
		}
	}
	return merged;
}

const FINISHED = new Set(["completed", "cancelled", "done"]);

export function isPlanFinished(
	plan: Pick<ProgressPlan, "status" | "phases">,
): boolean {
	if (FINISHED.has(plan.status)) return true;
	return (
		plan.phases.length > 0 &&
		plan.phases.every((phase) => FINISHED.has(phase.status))
	);
}
