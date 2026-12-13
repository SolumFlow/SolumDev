import {
	type SharedCause,
	sharedCausesOf,
} from "../../components/CheckQueue/utils/sharedCausesOf";
import type { PlanTableEntry } from "../../components/PlanTable";
import type {
	PlannerBoardData,
	PlannerBoardState,
	PlannerPhase,
} from "../../hooks/usePlannerBoard";
import type { MergeState } from "../mergeState";
import { movingPhases, type PhaseMoveKind } from "../phaseMove";
import { type PhaseMoveItem, phaseMoveItemsOf } from "../phaseMoveItems";
import type { PullRequestStatus } from "../phaseStatus";
import { firstOpenPhase } from "../planCommands";
import {
	holdsStarts,
	type PlannerCondition,
	type PlannerNote,
	phaseRef,
	planFolderOf,
	plannerConditionOf,
	plannerLists,
	plannerNotesOf,
	plannerProjectsOf,
} from "../plannerLists";
import type { RepairState } from "../repairState";

/** One phase that moves right now, as the app's own sessions and checks say. */
export interface PlannerNowItem {
	entry: PlanTableEntry;
	item: PhaseMoveItem;
	/** Other phases the same pull request serves. */
	also: number[];
}

/**
 * What stands behind a row. The planner calls a phase running on the project's
 * word; the app knows whether a session works on it. Where the two differ the
 * app's own view is shown: its status, a session that went quiet, or no session
 * at all.
 */
export type PlannerRowSeen = "planner" | "app" | "quiet" | "no-session";

/** One row of the planner, with the app's own plan and phase when its plan list has them. */
export interface PlannerRow {
	phase: PlannerPhase;
	entry: PlanTableEntry | null;
	item: PhaseMoveItem | null;
	seen: PlannerRowSeen;
}

/**
 * Start and Continue act on a plan's first open phase. Only the row of that
 * phase offers them, and only while the app sees no work on it.
 */
export function offersPlanStart(row: PlannerRow): boolean {
	const { entry, item } = row;
	if (!entry || !item) return false;
	const kind = item.move.kind;
	return (
		(kind === "not-started" || kind === "quiet") &&
		firstOpenPhase(entry.model)?.n === item.phase.n
	);
}

/** A reason of the planner, or a phase it calls running that no session works on. */
export type UnattendedCode = PlannerPhase["reason"]["code"] | "no-session";

export interface PlannerOverviewLists {
	data: PlannerBoardData;
	/** False when the planner reads other projects only. */
	linked: boolean;
	condition: PlannerCondition | null;
	/** The order may be wrong, so no row offers a start. */
	hold: boolean;
	queue: PlannerRow[];
	unattended: { code: UnattendedCode; rows: PlannerRow[] }[];
	later: number;
	startable: number;
	notes: PlannerNote[];
	causes: SharedCause[];
	/** Red pull requests of one cause, which the queue shows as one row. */
	sharedNumbers: number[];
}

export interface PlannerOverview {
	now: PlannerNowItem[];
	/** Null while there is no running planner to list from. */
	lists: PlannerOverviewLists | null;
}

interface PullRequestStates {
	stateOf: (pr: PullRequestStatus) => RepairState | null;
	mergeOf: (pr: PullRequestStatus) => MergeState | null;
}

const MOVES_NOW: ReadonlySet<PhaseMoveKind> = new Set([
	"repairing",
	"working",
	"check-running",
	"check-queued",
	"ready-to-merge",
]);
const ONE_ROW_PER_PULL_REQUEST: ReadonlySet<PhaseMoveKind> = new Set([
	"check-running",
	"check-queued",
	"ready-to-merge",
]);

/**
 * What runs now comes from the app's own sessions and checks, never from the
 * planner: a phase "works" only while an agent does. The planner adds what
 * comes next and why.
 */
export function plannerOverviewOf({
	board,
	projectId,
	entries,
	entriesLoaded = true,
	pullRequests,
}: {
	board: PlannerBoardState;
	projectId: string | null;
	entries: readonly PlanTableEntry[];
	/** False while the plan list loads or failed: then no row says the app sees no session. */
	entriesLoaded?: boolean;
	pullRequests: PullRequestStates | null;
}): PlannerOverview {
	const open = entries.filter((entry) => entry.status.kind !== "done");
	const plans = open.map((entry) => ({
		entry,
		items: phaseMoveItemsOf(entry.model, entry.status.rows, pullRequests),
	}));
	const shownElsewhere = new Set<string>();
	const seen = new Map<string, PlannerNowItem>();
	const now: PlannerNowItem[] = [];
	const moving = movingPhases(
		plans.flatMap(({ entry, items }) =>
			items.map((item) => ({ ...item, entry })),
		),
	);
	for (const { entry, ...item } of moving) {
		const kind = item.move.kind;
		if (kind !== "you" && !MOVES_NOW.has(kind)) continue;
		shownElsewhere.add(phaseRef(entry.model.plan.key, item.phase.n));
		if (kind === "you") continue;
		const pr = item.move.pr;
		const key =
			pr && ONE_ROW_PER_PULL_REQUEST.has(kind)
				? `${entry.model.plan.key}:${pr.repo ?? ""}#${pr.number}`
				: null;
		const first = key ? seen.get(key) : undefined;
		if (first) {
			first.also.push(item.phase.n);
			continue;
		}
		const row: PlannerNowItem = { entry, item, also: [] };
		if (key) seen.set(key, row);
		now.push(row);
	}
	if (board.kind !== "ready" || board.data.mode === "off") {
		return { now, lists: null };
	}

	const data = board.data;
	const projects = plannerProjectsOf(data, projectId);
	const causes = sharedCausesOf(
		board,
		projectId,
		new Set(
			open.flatMap((entry) =>
				entry.model.pullRequests
					.filter(
						(pr) =>
							pr.checks === "failed" &&
							pr.stage !== "merged" &&
							pr.stage !== "closed",
					)
					.map((pr) => pr.number),
			),
		),
	);
	const sharedNumbers = [...new Set(causes.flatMap((cause) => cause.numbers))];
	const shared = new Set(sharedNumbers);
	const lists = plannerLists(
		data.phases.filter(
			(phase) =>
				projects.has(phase.projectId) &&
				!(
					typeof phase.about?.pullRequest === "number" &&
					shared.has(phase.about.pullRequest)
				),
		),
		shownElsewhere,
	);
	const planOfFolder = new Map(
		plans.map((plan) => [plan.entry.model.plan.key, plan]),
	);
	const rowOf = (phase: PlannerPhase): PlannerRow => {
		const folder = planFolderOf(phase);
		const plan = folder ? planOfFolder.get(folder) : undefined;
		const number = phase.about?.phaseNumber;
		const item = plan?.items.find((one) => one.phase.n === number) ?? null;
		const kind = item?.move.kind;
		const live = !!item?.rows.some((session) => !!session.agentTerminalId);
		return {
			phase,
			entry: plan?.entry ?? null,
			item,
			seen:
				phase.group !== "running" || data.simulation || !entriesLoaded || !kind
					? "planner"
					: kind === "not-started" || (kind === "quiet" && !live)
						? "no-session"
						: kind === "quiet"
							? "quiet"
							: "app",
		};
	};
	const placed = lists.queue
		.map(rowOf)
		.filter((row) => !(row.seen === "app" && row.item?.move.kind === "in-dev"));
	const noSession = placed.filter((row) => row.seen === "no-session");
	const unattended: PlannerOverviewLists["unattended"] = lists.unattended.map(
		(group) => ({ code: group.code, rows: group.phases.map(rowOf) }),
	);
	if (noSession.length > 0) {
		unattended.push({ code: "no-session", rows: noSession });
	}
	const condition = plannerConditionOf(data, projects);
	return {
		now,
		lists: {
			data,
			linked: projects.size > 0,
			condition,
			hold: holdsStarts(condition) || !!board.unreachable,
			queue: placed.filter((row) => row.seen !== "no-session"),
			unattended,
			later: lists.later,
			startable: lists.startable,
			notes: plannerNotesOf(data, projects),
			causes,
			sharedNumbers,
		},
	};
}
