import type { PlanPhase, PlanRecord } from "./build-plans-from-files";

export interface PlanSession {
	workspaceId: string;
	name: string;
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
}

export interface WorktreePlans {
	workspaceId: string;
	name: string;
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

/** The base branch's plans, overlaid with each worktree's newer files and its session. */
export function mergePlanSources(
	base: Map<string, PlanRecord>,
	worktrees: WorktreePlans[],
): Map<string, ProgressPlan> {
	const merged = new Map<string, ProgressPlan>();
	for (const [key, plan] of base) merged.set(key, { ...plan, sessions: [] });
	for (const worktree of worktrees) {
		for (const [key, plan] of worktree.plans) {
			const current = merged.get(key);
			merged.set(key, {
				...(current ?? { sessions: [] }),
				...plan,
				phases: mergePhases(current?.phases ?? [], plan.phases),
				sessions: current?.sessions ?? [],
				sourceWorkspaceId: worktree.workspaceId,
			});
		}
	}
	for (const worktree of worktrees) {
		const planName = worktree.session?.plan;
		if (!planName) continue;
		const key = findPlanKey(merged, planName);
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
