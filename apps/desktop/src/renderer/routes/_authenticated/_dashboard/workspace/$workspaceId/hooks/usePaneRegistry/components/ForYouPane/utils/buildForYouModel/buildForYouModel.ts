import { type FirstThingCandidate, rankFirstThings } from "../rankFirstThings";

export interface PlanSessionInput {
	workspaceId: string;
	name: string;
}

export interface PlanWorkspaceInput {
	workspaceId: string;
	name: string;
	mergedIntoBase: boolean | null;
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
	}[];
	sessions: PlanSessionInput[];
	/** Absent from hosts that predate it. */
	workspaces?: PlanWorkspaceInput[];
	sourceWorkspaceId?: string;
	/** Where the work is; absent from hosts that predate it. */
	location?: PlanLocationInput;
}

export interface ActionInput {
	id: string;
	title: string;
	plan?: string | null;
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
	askedAt: number;
	questions: unknown[];
}

export type PhaseState = "done" | "running" | "you" | "later";

export interface ModelPhase {
	n: number;
	title: string;
	state: PhaseState;
	sessionName: string | null;
}

export interface ModelPlan<A extends ActionInput, Q extends QuestionSetInput> {
	plan: PlanInput;
	phases: ModelPhase[];
	doneCount: number;
	openActions: A[];
	closedActions: A[];
	questionSets: Q[];
	/** Ready actions plus open questions. */
	waitingCount: number;
	/** Oldest open thing for the user, else the plan's last update. Waiting plans list oldest first, the others newest first. */
	quietSince: number | null;
	/** Where an action's command runs when its own workspace is gone. */
	workspaceId: string | null;
}

export type FirstThing<A, Q> = FirstThingCandidate &
	(
		| {
				kind: "action";
				action: A;
				planKey: string | null;
				planTitle: string | null;
		  }
		| {
				kind: "questions";
				set: Q;
				planKey: string | null;
				planTitle: string | null;
		  }
	);

export interface ForYouModel<
	A extends ActionInput,
	Q extends QuestionSetInput,
> {
	plans: ModelPlan<A, Q>[];
	looseActions: A[];
	looseQuestionSets: Q[];
	waitingCount: number;
	/** Things that take ten minutes or less; a question counts as one click. */
	quickCount: number;
	waitingPlanCount: number;
	first: FirstThing<A, Q>[];
}

export const FINISHED_STATUSES: ReadonlySet<string> = new Set([
	"completed",
	"cancelled",
	"done",
]);
const RUNNING = new Set(["in-progress", "in-review"]);
const QUICK_MINUTES = 10;

/** `in_progress`, `In-Progress` and `complete` read as the statuses they mean. */
export function normalizePlanStatus(status: string): string {
	const normal = status.trim().toLowerCase().replaceAll("_", "-");
	return normal === "complete" ? "completed" : normal;
}

function phaseState(
	phase: PlanInput["phases"][number],
	blockedBy: Set<number>,
	asking: Set<number>,
): PhaseState {
	const status = normalizePlanStatus(phase.status);
	if (FINISHED_STATUSES.has(status)) return "done";
	if (blockedBy.has(phase.n) || asking.has(phase.n)) return "you";
	if (phase.session || RUNNING.has(status)) return "running";
	return "later";
}

function parseDate(value: string | null): number | null {
	if (!value) return null;
	const time = Date.parse(value);
	return Number.isNaN(time) ? null : time;
}

/** Plans with their phases, actions and questions, ready for the For you tab. */
export function buildForYouModel<
	A extends ActionInput,
	Q extends QuestionSetInput,
>(plans: PlanInput[], actions: A[], questionSets: Q[]): ForYouModel<A, Q> {
	const planByKey = new Map(plans.map((plan) => [plan.key, plan]));
	const planByWorkspace = new Map<string, PlanInput>();
	for (const plan of plans) {
		for (const session of plan.sessions)
			planByWorkspace.set(session.workspaceId, plan);
	}
	const looseActions: A[] = [];
	const looseQuestionSets: Q[] = [];
	const first: FirstThing<A, Q>[] = [];

	const models = plans.map((plan): ModelPlan<A, Q> => {
		const own = actions.filter((action) => action.plan === plan.key);
		const openActions = own.filter((action) => action.status === "open");
		const closedActions = own.filter((action) => action.status !== "open");
		const sets = questionSets.filter(
			(set) => planByWorkspace.get(set.workspaceId) === plan,
		);
		const blockedBy = new Set(
			openActions.flatMap((action) => action.blocksPhases ?? []),
		);
		const asking = new Set(
			plan.phases
				.filter((phase) =>
					sets.some((set) => set.workspaceId === phase.session?.workspaceId),
				)
				.map((phase) => phase.n),
		);
		const phases = plan.phases.map((phase) => ({
			n: phase.n,
			title: phase.title,
			state: phaseState(phase, blockedBy, asking),
			sessionName: phase.session?.name ?? null,
		}));
		const ready = openActions.filter((action) => action.ready);
		const since = [
			...openActions.map((action) => action.createdAt),
			...sets.map((set) => set.askedAt),
		];
		return {
			plan,
			phases,
			doneCount: phases.filter((phase) => phase.state === "done").length,
			openActions,
			closedActions,
			questionSets: sets,
			waitingCount:
				ready.length + sets.reduce((sum, set) => sum + set.questions.length, 0),
			quietSince:
				since.length > 0
					? Math.min(...since)
					: parseDate(plan.updated ?? plan.created),
			workspaceId:
				plan.sourceWorkspaceId ?? plan.sessions[0]?.workspaceId ?? null,
		};
	});

	for (const action of actions) {
		if (action.status !== "open") continue;
		const plan = action.plan ? planByKey.get(action.plan) : undefined;
		if (!plan) looseActions.push(action);
		if (!action.ready) continue;
		first.push({
			kind: "action",
			action,
			id: action.id,
			due: action.due ?? null,
			blocks: action.blocksPhases?.length ?? 0,
			minutes: action.minutes ?? null,
			createdAt: action.createdAt,
			planKey: plan?.key ?? null,
			planTitle: plan?.title ?? null,
		});
	}
	for (const set of questionSets) {
		const plan = planByWorkspace.get(set.workspaceId);
		if (!plan) looseQuestionSets.push(set);
		first.push({
			kind: "questions",
			set,
			id: set.id,
			due: null,
			blocks: 1,
			minutes: 1,
			createdAt: set.askedAt,
			planKey: plan?.key ?? null,
			planTitle: plan?.title ?? null,
		});
	}

	const readyActions = actions.filter(
		(action) => action.status === "open" && action.ready,
	);
	const questionCount = questionSets.reduce(
		(sum, set) => sum + set.questions.length,
		0,
	);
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
		waitingCount: readyActions.length + questionCount,
		quickCount:
			readyActions.filter(
				(action) =>
					action.minutes !== null &&
					action.minutes !== undefined &&
					action.minutes <= QUICK_MINUTES,
			).length + questionCount,
		waitingPlanCount: models.filter((model) => model.waitingCount > 0).length,
		first: rankFirstThings(first),
	};
}
