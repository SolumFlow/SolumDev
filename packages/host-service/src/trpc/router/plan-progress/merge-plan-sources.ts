import type { AgentStart } from "../../../terminal-agents/recorded-agent-start";
import type { PlanPhase, PlanRecord } from "./build-plans-from-files";
import type { PlanLocation } from "./plan-location";

/** A terminal whose own status file names the plan, with the agent start that wrote it. */
export interface PlanSessionTerminal {
	terminalId: string;
	agent: AgentStart;
	phase: number | null;
}

export interface PlanSession {
	workspaceId: string;
	name: string;
	/** The workspace-wide status file names the plan. Absent from older hosts. */
	statusFile?: boolean;
	/** Terminals whose own status file names the plan. */
	terminals?: PlanSessionTerminal[];
}

/**
 * How a workspace is tied to a plan. Only "session" is a confirmed tie: its
 * status file names the plan. "branch" and "files" are read-only hints.
 */
export type PlanWorkspaceLink = "session" | "branch" | "files";

export interface PlanWorkspace {
	workspaceId: string;
	name: string;
	/** Whether the workspace's HEAD is in the base branch; `null` when unknown. */
	mergedIntoBase: boolean | null;
	link: PlanWorkspaceLink;
}

export interface ProgressPhase extends PlanPhase {
	session?: PlanSession;
}

export interface ProgressPlan extends Omit<PlanRecord, "phases"> {
	phases: ProgressPhase[];
	/** The workspace whose files were newer than the base branch, if any. */
	sourceWorkspaceId?: string;
	/** Workspaces whose status file names this plan. */
	sessions: PlanSession[];
	/**
	 * Workspaces whose status file names no known plan, but whose issue,
	 * files or branch point to this one: a link to confirm, never a recipient.
	 */
	suggestedSessions: PlanSession[];
	/** Workspaces that belong to this plan: by session, changed plan files or branch. */
	workspaces: PlanWorkspace[];
	/** Where the work is: its own branch, dev or main. Set when the plans are read. */
	location?: PlanLocation;
	/** PRs a session or the voorman linked to phases of this plan. */
	pullRequests: PlanPullRequestRef[];
}

/** A PR linked to phases; one PR may serve several phases. */
export interface PlanPullRequestRef {
	number: number;
	/** `owner/name`, when the link named it. */
	repo: string | null;
	phases: number[];
}

export interface WorktreePlans {
	workspaceId: string;
	name: string;
	branch?: string;
	mergedIntoBase?: boolean | null;
	plans: Map<string, PlanRecord>;
	/** From the session's status file. */
	session?: { plan?: string | null; phase?: number | null };
	/** From each terminal's own status file, when an agent wrote it. */
	terminals?: {
		terminalId: string;
		agent: AgentStart;
		plan: string | null;
		phase: number | null;
	}[];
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

/** The plan with this key, else the one plan with this title; two plans with the title name none. */
function findPlanKey(
	plans: Map<string, ProgressPlan>,
	name: string,
): string | null {
	if (plans.has(name)) return name;
	const wanted = name.trim().toLowerCase();
	return onlyOne(
		[...plans.values()]
			.filter((plan) => plan.title.trim().toLowerCase() === wanted)
			.map((plan) => plan.key),
	);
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

/** The plan a worktree's session names in its status file. */
function sessionPlanKey(
	plans: Map<string, ProgressPlan>,
	worktree: WorktreePlans,
): string | null {
	const name = worktree.session?.plan?.trim();
	return name ? findPlanKey(plans, name) : null;
}

/**
 * For a session whose status file names no known plan: the one plan its
 * issue, files or branch point to. Only ever shown as a suggestion.
 */
function suggestedPlanKey(
	plans: Map<string, ProgressPlan>,
	worktree: WorktreePlans,
): string | null {
	const name = worktree.session?.plan?.trim();
	if (!name || findPlanKey(plans, name)) return null;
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
		merged.set(key, {
			...plan,
			sessions: [],
			suggestedSessions: [],
			workspaces: [],
			pullRequests: [],
		});
	for (const worktree of worktrees) {
		for (const [key, plan] of worktree.plans) {
			const current = merged.get(key);
			merged.set(key, {
				...(current ?? {
					sessions: [],
					suggestedSessions: [],
					workspaces: [],
					pullRequests: [],
				}),
				...plan,
				phases: mergePhases(current?.phases ?? [], plan.phases),
				sessions: current?.sessions ?? [],
				suggestedSessions: current?.suggestedSessions ?? [],
				workspaces: current?.workspaces ?? [],
				pullRequests: current?.pullRequests ?? [],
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
	const terminalKeys = new Map<string, Set<string>>();
	for (const worktree of worktrees) {
		const suggested = suggestedPlanKey(merged, worktree);
		merged.get(suggested ?? "")?.suggestedSessions.push({
			workspaceId: worktree.workspaceId,
			name: worktree.name,
		});
		const byPlan = new Map<
			string,
			{
				statusFile: boolean;
				terminals: PlanSessionTerminal[];
				phases: number[];
			}
		>();
		const entry = (key: string) => {
			const found = byPlan.get(key) ?? {
				statusFile: false,
				terminals: [],
				phases: [],
			};
			byPlan.set(key, found);
			return found;
		};
		const key = sessionKeys.get(worktree.workspaceId);
		if (key && merged.has(key)) {
			entry(key).statusFile = true;
			if (worktree.session?.phase != null)
				entry(key).phases.push(worktree.session.phase);
		}
		for (const terminal of worktree.terminals ?? []) {
			const name = terminal.plan?.trim();
			const terminalKey = name ? findPlanKey(merged, name) : null;
			if (!terminalKey) continue;
			const found = entry(terminalKey);
			found.terminals.push({
				terminalId: terminal.terminalId,
				agent: terminal.agent,
				phase: terminal.phase,
			});
			if (terminal.phase !== null) found.phases.unshift(terminal.phase);
		}
		terminalKeys.set(worktree.workspaceId, new Set(byPlan.keys()));
		for (const [planKey, found] of byPlan) {
			const plan = merged.get(planKey);
			if (!plan) continue;
			const session: PlanSession = {
				workspaceId: worktree.workspaceId,
				name: worktree.name,
				statusFile: found.statusFile,
				...(found.terminals.length > 0 ? { terminals: found.terminals } : {}),
			};
			plan.sessions.push(session);
			const owned = { workspaceId: session.workspaceId, name: session.name };
			plan.phases = plan.phases.map((item) =>
				found.phases.includes(item.n) && !item.session
					? { ...item, session: owned }
					: item,
			);
		}
	}
	for (const worktree of worktrees) {
		const named = terminalKeys.get(worktree.workspaceId) ?? new Set<string>();
		for (const plan of merged.values()) {
			const link: PlanWorkspaceLink | null = named.has(plan.key)
				? "session"
				: sameBranch(plan.branch, worktree.branch)
					? "branch"
					: worktree.plans.has(plan.key)
						? "files"
						: null;
			if (!link) continue;
			plan.workspaces.push({
				workspaceId: worktree.workspaceId,
				name: worktree.name,
				mergedIntoBase: worktree.mergedIntoBase ?? null,
				link,
			});
		}
	}
	return merged;
}

/** Puts each linked PR on the plan its link names; a name two plans share links nothing. */
export function attachPullRequests(
	plans: Map<string, ProgressPlan>,
	links: {
		plan: string;
		phases: number[];
		repo: string | null;
		number: number;
	}[],
): void {
	for (const link of links) {
		const key = findPlanKey(plans, link.plan.trim());
		const plan = key ? plans.get(key) : undefined;
		if (!plan) continue;
		const repo = link.repo?.toLowerCase() ?? null;
		const known = plan.pullRequests.find(
			(item) =>
				item.number === link.number &&
				(item.repo === null || repo === null || item.repo === repo),
		);
		if (known) {
			known.phases = [...new Set([...known.phases, ...link.phases])].sort(
				(a, b) => a - b,
			);
			known.repo ??= repo;
		} else {
			plan.pullRequests.push({
				number: link.number,
				repo,
				phases: [...link.phases].sort((a, b) => a - b),
			});
		}
	}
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
