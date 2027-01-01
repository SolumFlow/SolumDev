import {
	type CheckEvidence,
	NO_CHECK_EVIDENCE,
	type PhasePullRequestInput,
	type PhaseStatus,
	type PullRequestStatus,
	phaseStatus,
	pullRequestStatus,
} from "../phaseStatus";

export interface PlanSessionInput {
	workspaceId: string;
	name: string;
	/** The workspace-wide status file names the plan. */
	statusFile?: boolean;
	/** Terminals whose own status file names the plan, with the agent start that wrote it. */
	terminals?: {
		terminalId: string;
		agent: { agentId: string; launchId?: string; startedAt: number };
		phase: number | null;
	}[];
}

export interface PlanWorkspaceInput {
	workspaceId: string;
	name: string;
	mergedIntoBase: boolean | null;
	/** How it is tied to the plan; absent from hosts that predate it, which counts as not tied. */
	link?: "session" | "branch" | "files";
}

export type PlanWhere = "branch" | "dev" | "main" | "unknown";

export interface PlanLocationInput {
	where: PlanWhere;
	branch: string | null;
	checkedAt: number;
}

export interface PlanInput {
	key: string;
	title: string;
	description: string | null;
	status: string;
	created: string | null;
	updated: string | null;
	/** The branch plan.md names; absent from hosts that predate it. */
	branch?: string | null;
	phases: {
		n: number;
		title: string;
		status: string;
		session?: PlanSessionInput;
		/** Phases it waits for; absent from hosts that predate it. */
		dependencies?: number[];
	}[];
	sessions: PlanSessionInput[];
	/** Sessions that may work on it, by issue, files or branch; absent from hosts that predate it. */
	suggestedSessions?: PlanSessionInput[];
	/** Absent from hosts that predate it. */
	workspaces?: PlanWorkspaceInput[];
	sourceWorkspaceId?: string;
	/** Where the work is; absent from hosts that predate it. */
	location?: PlanLocationInput;
	/** Linked PRs and the PRs of plan workspaces; absent from hosts that predate it. */
	pullRequests?: PhasePullRequestInput[];
}

/** The plan (folder or title) and phase a session reported when it made a record. */
export interface ReportedPlan {
	plan: string;
	phase: number | null;
}

export interface ActionInput {
	id: string;
	title: string;
	plan?: string | null;
	reported?: ReportedPlan | null;
	blocksPhases?: number[] | null;
	status: "open" | "done" | "cancelled";
	ready: boolean;
	waitsFor?: string | null;
	minutes?: number | null;
	due?: string | null;
	createdAt: number;
	closedAt?: number;
	workspaceId: string;
}

export interface QuestionSetInput {
	id: string;
	workspaceId: string;
	reported?: ReportedPlan | null;
	askedAt: number;
	questions: unknown[];
	/** Set when the user put the questions aside. */
	parkedAt?: number;
	/** A question window of the session. Absent: a card from before those. */
	source?: "dialog";
}

export type PhaseState = "done" | "running" | "you" | "later";

export interface ModelPhase {
	n: number;
	title: string;
	state: PhaseState;
	sessionName: string | null;
	/** The session's agent works now. A session that only named the phase in its status file does not count. */
	sessionWorking: boolean;
	/** The one status every view shows for this phase. */
	status: PhaseStatus;
}

export interface ModelPlan<A extends ActionInput, Q extends QuestionSetInput> {
	plan: PlanInput;
	phases: ModelPhase[];
	/** Each PR once, also when it serves two phases. */
	pullRequests: PullRequestStatus[];
	doneCount: number;
	openActions: A[];
	closedActions: A[];
	questionSets: Q[];
	/** Ready actions plus sessions that ask: the rows the user can act on now. */
	waitingCount: number;
	/** Oldest open thing for the user, else the plan's last update. Waiting plans list oldest first, the others newest first. */
	quietSince: number | null;
	/** Where an action's command runs when its own workspace is gone. */
	workspaceId: string | null;
}

interface PlanRef {
	planKey: string | null;
	planTitle: string | null;
}

export interface ListedAction<A> extends PlanRef {
	action: A;
}

export interface ListedQuestions<Q> extends PlanRef {
	set: Q;
}

export interface ForYouModel<
	A extends ActionInput,
	Q extends QuestionSetInput,
> {
	plans: ModelPlan<A, Q>[];
	looseActions: A[];
	looseQuestionSets: Q[];
	/** Mock-ups plus actions: the one number every view shows. */
	waitingCount: number;
	/** Things that take ten minutes or less; a question counts as one click. */
	quickCount: number;
	waitingPlanCount: number;
	/** Mock-ups a session asks about, newest first. */
	mockUps: ListedQuestions<Q>[];
	/** Actions the user can do now, newest first. */
	actions: ListedAction<A>[];
	/** Open actions that wait for something else first, newest first; they count in no number. */
	laterActions: ListedAction<A>[];
	/** Cards from before question windows, newest first; they count in no number. */
	oldQuestions: ListedQuestions<Q>[];
}

export const FINISHED_STATUSES: ReadonlySet<string> = new Set([
	"completed",
	"cancelled",
	"done",
]);
const RUNNING = new Set(["in-progress", "in-review"]);
const NO_ONE_WORKS: ReadonlySet<string> = new Set();
const QUICK_MINUTES = 10;

/** `in_progress`, `In-Progress` and `complete` read as the statuses they mean. */
export function normalizePlanStatus(status: string): string {
	const normal = status.trim().toLowerCase().replaceAll("_", "-");
	return normal === "complete" ? "completed" : normal;
}

function phaseState(
	phase: PlanInput["phases"][number],
	status: PhaseStatus,
	blockedBy: Set<number>,
	asking: Set<number>,
): PhaseState {
	if (status.progress === "done" || status.progress === "cancelled")
		return "done";
	const fileStatus = normalizePlanStatus(phase.status);
	if (blockedBy.has(phase.n) || asking.has(phase.n)) return "you";
	if (phase.session || RUNNING.has(fileStatus)) return "running";
	return "later";
}

function parseDate(value: string | null): number | null {
	if (!value) return null;
	const time = Date.parse(value);
	return Number.isNaN(time) ? null : time;
}

function planRef(plan: PlanInput | undefined): PlanRef {
	return { planKey: plan?.key ?? null, planTitle: plan?.title ?? null };
}

/** Plans with their phases, actions and questions, ready for the For you tab. */
export function buildForYouModel<
	A extends ActionInput,
	Q extends QuestionSetInput,
>(
	plans: PlanInput[],
	actions: A[],
	questionSets: Q[],
	checks: CheckEvidence = NO_CHECK_EVIDENCE,
	workingWorkspaceIds: ReadonlySet<string> = NO_ONE_WORKS,
): ForYouModel<A, Q> {
	const worksOn = (phase: PlanInput["phases"][number]) =>
		phase.session !== undefined &&
		workingWorkspaceIds.has(phase.session.workspaceId);
	const planByKey = new Map(plans.map((plan) => [plan.key, plan]));
	const planByWorkspace = new Map<string, PlanInput>();
	for (const plan of plans) {
		for (const session of plan.sessions)
			planByWorkspace.set(session.workspaceId, plan);
	}
	const planNamed = (name: string): PlanInput | undefined => {
		const byKey = planByKey.get(name);
		if (byKey) return byKey;
		const titled = plans.filter((plan) => plan.title === name);
		return titled.length === 1 ? titled[0] : undefined;
	};
	const planOfSet = (set: Q): PlanInput | undefined =>
		set.reported
			? planNamed(set.reported.plan)
			: planByWorkspace.get(set.workspaceId);
	const planOfAction = (action: A): PlanInput | undefined =>
		action.plan
			? planByKey.get(action.plan)
			: action.reported
				? planNamed(action.reported.plan)
				: undefined;
	const looseActions: A[] = [];
	const looseQuestionSets: Q[] = [];

	const models = plans.map((plan): ModelPlan<A, Q> => {
		const own = actions.filter((action) => planOfAction(action) === plan);
		const openActions = own.filter((action) => action.status === "open");
		const closedActions = own.filter((action) => action.status !== "open");
		const sets = questionSets.filter((set) => planOfSet(set) === plan);
		const asksPhase = (set: Q, phase: PlanInput["phases"][number]) =>
			set.reported
				? set.reported.phase === phase.n
				: set.workspaceId === phase.session?.workspaceId;
		const blockedBy = new Set(
			openActions.flatMap((action) => action.blocksPhases ?? []),
		);
		const asking = new Set(
			plan.phases
				.filter((phase) => sets.some((set) => asksPhase(set, phase)))
				.map((phase) => phase.n),
		);
		const pullRequests = (plan.pullRequests ?? []).map((pr) =>
			pullRequestStatus(pr, checks),
		);
		const statuses = new Map<number, PhaseStatus>();
		const computing = new Set<number>();
		const statusOf = (phase: PlanInput["phases"][number]): PhaseStatus => {
			const known = statuses.get(phase.n);
			if (known) return known;
			computing.add(phase.n);
			const status = phaseStatus(
				{
					n: phase.n,
					fileStatus: normalizePlanStatus(phase.status),
					dependencies: phase.dependencies ?? [],
					sessionName: phase.session?.name ?? null,
					sessionWorking: worksOn(phase),
					questionCount: sets
						.filter((set) => asksPhase(set, phase))
						.reduce((sum, set) => sum + set.questions.length, 0),
					actions: openActions
						.filter((action) => action.blocksPhases?.includes(phase.n))
						.map((action) => ({
							id: action.id,
							title: action.title,
							ready: action.ready,
						})),
				},
				pullRequests,
				doneOf,
			);
			computing.delete(phase.n);
			statuses.set(phase.n, status);
			return status;
		};
		// An unknown phase or a loop between phases holds nothing back.
		function doneOf(n: number): boolean {
			const phase = plan.phases.find((item) => item.n === n);
			if (!phase || computing.has(n)) return true;
			const progress = statusOf(phase).progress;
			return progress === "done" || progress === "cancelled";
		}
		for (const phase of plan.phases) statusOf(phase);
		const phases = plan.phases.map((phase) => {
			const status = statuses.get(phase.n) as PhaseStatus;
			return {
				n: phase.n,
				title: phase.title,
				state: phaseState(phase, status, blockedBy, asking),
				sessionName: phase.session?.name ?? null,
				sessionWorking: worksOn(phase),
				status,
			};
		});
		const ready = openActions.filter((action) => action.ready);
		const waitingSets = sets.filter((set) => set.parkedAt === undefined);
		const since = [
			...openActions.map((action) => action.createdAt),
			...waitingSets.map((set) => set.askedAt),
		];
		return {
			plan,
			phases,
			pullRequests,
			doneCount: phases.filter((phase) => phase.state === "done").length,
			openActions,
			closedActions,
			questionSets: sets,
			waitingCount: ready.length + waitingSets.length,
			quietSince:
				since.length > 0
					? Math.min(...since)
					: parseDate(plan.updated ?? plan.created),
			workspaceId:
				plan.sourceWorkspaceId ?? plan.sessions[0]?.workspaceId ?? null,
		};
	});

	const everyAction: ListedAction<A>[] = [];
	for (const action of actions) {
		if (action.status !== "open") continue;
		const plan = planOfAction(action);
		if (!plan) looseActions.push(action);
		everyAction.push({ action, ...planRef(plan) });
	}
	everyAction.sort((a, b) => b.action.createdAt - a.action.createdAt);
	const listedQuestions: ListedQuestions<Q>[] = [];
	for (const set of questionSets) {
		const plan = planOfSet(set);
		if (!plan) looseQuestionSets.push(set);
		listedQuestions.push({ set, ...planRef(plan) });
	}
	listedQuestions.sort((a, b) => b.set.askedAt - a.set.askedAt);
	const mockUps = listedQuestions.filter(({ set }) => set.source === "dialog");
	const readyListed = everyAction.filter(({ action }) => action.ready);

	const readyActions = actions.filter(
		(action) => action.status === "open" && action.ready,
	);
	const questionCount = questionSets
		.filter((set) => set.parkedAt === undefined)
		.reduce((sum, set) => sum + set.questions.length, 0);
	const sorted = [...models].sort((a, b) => {
		const waits = Number(b.waitingCount > 0) - Number(a.waitingCount > 0);
		if (waits !== 0) return waits;
		const since =
			a.waitingCount > 0
				? (a.quietSince ?? Number.POSITIVE_INFINITY) -
					(b.quietSince ?? Number.POSITIVE_INFINITY)
				: (b.quietSince ?? 0) - (a.quietSince ?? 0);
		return since || b.plan.key.localeCompare(a.plan.key);
	});
	return {
		plans: sorted,
		looseActions,
		looseQuestionSets,
		waitingCount: mockUps.length + readyListed.length,
		quickCount:
			readyActions.filter(
				(action) =>
					action.minutes !== null &&
					action.minutes !== undefined &&
					action.minutes <= QUICK_MINUTES,
			).length + questionCount,
		waitingPlanCount: models.filter((model) => model.waitingCount > 0).length,
		mockUps,
		actions: readyListed,
		laterActions: everyAction.filter(({ action }) => !action.ready),
		oldQuestions: listedQuestions.filter(({ set }) => set.source !== "dialog"),
	};
}
