import type {
	PlannerBoardData,
	PlannerPhase,
} from "../../hooks/usePlannerBoard";

type ReasonCode = PlannerPhase["reason"]["code"];
type ProjectProblem = NonNullable<
	PlannerBoardData["projects"][number]["problem"]
>;

/**
 * The planner's projects that are the pane's own project. A simulation has
 * example projects only, so it shows all of them.
 */
export function plannerProjectsOf(
	board: Pick<PlannerBoardData, "simulation" | "projectIds" | "hostProjects">,
	projectId: string | null,
): Set<string> {
	if (board.simulation) return new Set(board.projectIds);
	return new Set(
		Object.entries(board.hostProjects ?? {})
			.filter(([, hostProjectId]) => hostProjectId === projectId)
			.map(([plannerProjectId]) => plannerProjectId),
	);
}

/** The plan folder a row is about, from `plans/<folder>/plan.md`. */
export function planFolderOf(
	phase: Pick<PlannerPhase, "about">,
): string | null {
	const parts = (phase.about?.planPath ?? "").split("/").filter(Boolean);
	return parts.length >= 2 ? (parts[parts.length - 2] ?? null) : null;
}

/** One phase of one plan folder, as the app's plan list and the board both know it. */
export const phaseRef = (planFolder: string, phaseNumber: number) =>
	`${planFolder}#${phaseNumber}`;

export function phaseRefOf(phase: Pick<PlannerPhase, "about">): string | null {
	const folder = planFolderOf(phase);
	const number = phase.about?.phaseNumber;
	return folder && typeof number === "number" ? phaseRef(folder, number) : null;
}

export interface UnattendedGroup {
	code: ReasonCode;
	phases: PlannerPhase[];
}

export interface PlannerLists {
	/** What comes next, in the planner's order. */
	queue: PlannerPhase[];
	/** What needs the user before it moves, one group per reason. */
	unattended: UnattendedGroup[];
	/** Open phases behind an earlier phase of their own plan. */
	later: number;
	/** Rows the planner would start or resume now. */
	startable: number;
}

const NEEDS_THE_USER: ReadonlySet<PlannerPhase["nextAction"]> = new Set([
	"resume-plan",
	"wait-for-approval",
	"wait-for-owner",
	"decide",
]);

export const startsNow = (phase: Pick<PlannerPhase, "decision">) =>
	phase.decision === "start" || phase.decision === "resume";

const needsTheUser = (phase: PlannerPhase) =>
	phase.decision === "needs-review" || NEEDS_THE_USER.has(phase.nextAction);

const planOf = (phase: PlannerPhase) => `${phase.projectId}/${phase.planId}`;
const numberOf = (phase: PlannerPhase) =>
	phase.about?.phaseNumber ?? Number.MAX_SAFE_INTEGER;

const inOrder = (a: PlannerPhase, b: PlannerPhase) =>
	(a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER) ||
	(a.group === "running" ? 0 : 1) - (b.group === "running" ? 0 : 1) ||
	planOf(a).localeCompare(planOf(b)) ||
	numberOf(a) - numberOf(b) ||
	a.key.localeCompare(b.key);

/**
 * The two lists under "Running now". A phase the app already shows elsewhere
 * stays out. Of the phases that only wait in the queue, a plan shows its first:
 * the later ones wait for that one anyway.
 */
export function plannerLists(
	phases: readonly PlannerPhase[],
	shownElsewhere: ReadonlySet<string>,
): PlannerLists {
	const open = phases.filter((phase) => {
		if (phase.group === "done") return false;
		const ref = phaseRefOf(phase);
		return !(ref && shownElsewhere.has(ref));
	});
	const firstOfPlan = new Map<string, PlannerPhase>();
	for (const phase of open) {
		if (phase.group !== "queue") continue;
		const first = firstOfPlan.get(planOf(phase));
		if (!first || numberOf(phase) < numberOf(first)) {
			firstOfPlan.set(planOf(phase), phase);
		}
	}
	const shown = open
		.filter(
			(phase) =>
				startsNow(phase) ||
				phase.group !== "queue" ||
				firstOfPlan.get(planOf(phase)) === phase,
		)
		.sort(inOrder);
	const groups = new Map<ReasonCode, PlannerPhase[]>();
	const queue: PlannerPhase[] = [];
	for (const phase of shown) {
		if (!needsTheUser(phase)) {
			queue.push(phase);
			continue;
		}
		const group = groups.get(phase.reason.code);
		if (group) group.push(phase);
		else groups.set(phase.reason.code, [phase]);
	}
	return {
		queue,
		unattended: [...groups].map(([code, list]) => ({ code, phases: list })),
		later: open.length - shown.length,
		startable: queue.filter(startsNow).length,
	};
}

export type PlannerCondition =
	| { kind: "silent"; since: number | null; missedRounds: number | null }
	| { kind: "schema"; found: number | null; expected: number }
	| { kind: "behind"; lastOkAt: number | null; problem: string | null }
	| { kind: "untrusted"; projectId: string }
	| {
			kind: "old-data";
			projectId: string;
			code: ProjectProblem["code"];
			measuredAt: number | null;
	  }
	| { kind: "emergency-stop" }
	| { kind: "starts-paused" };

/**
 * The one thing that makes the order below less than certain, worst first.
 * Null means the planner runs on fresh data and holds nothing back.
 */
export function plannerConditionOf(
	board: PlannerBoardData,
	projects: ReadonlySet<string>,
): PlannerCondition | null {
	if (board.mode === "off") return null;
	const alarm = board.watchdog?.state === "alarm" ? board.watchdog : null;
	if (alarm || (board.coordinator && !board.coordinator.running)) {
		return {
			kind: "silent",
			since: alarm?.since ?? board.coordinator?.heartbeatAt ?? null,
			missedRounds: alarm?.missedRounds ?? null,
		};
	}
	if (board.schema && board.schema.fit !== "ok") {
		return {
			kind: "schema",
			found: board.schema.found,
			expected: board.schema.expected,
		};
	}
	if (board.rounds.fresh === false) {
		return {
			kind: "behind",
			lastOkAt: board.rounds.lastOkAt,
			problem: board.problem,
		};
	}
	const blocking = board.projects
		.filter((project) => projects.has(project.projectId))
		.flatMap((project) =>
			[project.problem, ...project.problems]
				.filter((problem): problem is ProjectProblem => !!problem)
				.filter((problem) => problem.blocks.includes("start"))
				.map((problem) => ({ project, problem })),
		);
	const untrusted = blocking.find(
		(item) => item.problem.code === "untrusted-version",
	);
	if (untrusted) {
		return { kind: "untrusted", projectId: untrusted.project.projectId };
	}
	const [old] = blocking;
	if (old) {
		return {
			kind: "old-data",
			projectId: old.project.projectId,
			code: old.problem.code,
			measuredAt: old.project.measuredAt ?? old.problem.measuredAt,
		};
	}
	if (board.controls.emergencyStop) return { kind: "emergency-stop" };
	if (board.controls.newStartsPaused) return { kind: "starts-paused" };
	return null;
}

/** The coordinator runs and its own first round is still to come. */
export function awaitsOwnRound(board: PlannerBoardData): boolean {
	const condition = plannerConditionOf(board, new Set());
	return condition?.kind === "behind" && condition.problem === null;
}

/** With one of these the order may be wrong, so a row offers no start. */
export const holdsStarts = (condition: PlannerCondition | null) =>
	condition !== null &&
	condition.kind !== "emergency-stop" &&
	condition.kind !== "starts-paused";

export interface PlannerNote {
	projectId: string;
	code: ProjectProblem["code"];
	count: number | null;
}

/** What a project could not tell the planner, without it holding anything back. */
export function plannerNotesOf(
	board: Pick<PlannerBoardData, "projects">,
	projects: ReadonlySet<string>,
): PlannerNote[] {
	return board.projects
		.filter((project) => projects.has(project.projectId))
		.flatMap((project) =>
			project.problems
				.filter((problem) => !problem.blocks.includes("start"))
				.map((problem) => ({
					projectId: project.projectId,
					code: problem.code,
					count: problem.count ?? null,
				})),
		);
}
