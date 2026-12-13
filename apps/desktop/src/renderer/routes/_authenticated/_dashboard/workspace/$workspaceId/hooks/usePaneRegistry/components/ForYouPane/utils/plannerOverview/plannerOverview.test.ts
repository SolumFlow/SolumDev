import { describe, expect, test } from "bun:test";
import {
	HOST_PROJECT,
	OFF_BOARD,
	OLD_DATA_BOARD,
	PROJECT,
	READ_ONLY_BOARD,
} from "../../components/PlannerTab/fixtures";
import type { PlanTableEntry } from "../../components/PlanTable";
import {
	CALENDAR_PLAN,
	CALENDAR_QUESTIONS,
	INVOICE_PLAN,
	NOTES_PLAN,
	NOW,
	SEARCH_PLAN,
	SESSION_ROWS,
} from "../../fixtures";
import type {
	PlannerBoardData,
	PlannerBoardState,
	PlannerPhase,
} from "../../hooks/usePlannerBoard";
import { buildForYouModel, type PlanInput } from "../buildForYouModel";
import { planStatus } from "../planStatus";
import { offersPlanStart, plannerOverviewOf } from "./plannerOverview";

const entriesOf = (plans: PlanInput[], rows = SESSION_ROWS): PlanTableEntry[] =>
	buildForYouModel(plans, [], [CALENDAR_QUESTIONS]).plans.map((plan) => ({
		model: plan,
		marked: false,
		status: planStatus(plan, rows, false, NOW),
	}));

const PLANS = [INVOICE_PLAN, CALENDAR_PLAN, SEARCH_PLAN, NOTES_PLAN];
const ENTRIES = entriesOf(PLANS);
/** The session of the invoice plan works, in place of waiting quietly for its check. */
const WORKING = entriesOf(
	PLANS,
	SESSION_ROWS.map((row) =>
		row.workspaceId === "ws-invoices"
			? { ...row, agentStatus: "working", waitingOn: { kind: "working" } }
			: row,
	),
);

const ready = (data: PlannerBoardData): PlannerBoardState => ({
	kind: "ready",
	data,
});

const overview = (
	board: PlannerBoardState,
	entries = ENTRIES,
	projectId: string | null = HOST_PROJECT,
) => plannerOverviewOf({ board, projectId, entries, pullRequests: null });

const phaseOf = (row: { phase: { planId: string; phaseId: string } }) =>
	`${row.phase.planId}/${row.phase.phaseId}`;

describe("plannerOverviewOf", () => {
	test("what runs now is what the app's sessions say, not what the planner calls running", () => {
		const { now, lists } = overview(ready(READ_ONLY_BOARD), WORKING);
		expect(
			now.map(({ entry, item }) => `${entry.model.plan.key}#${item.phase.n}`),
		).toEqual(["261209-invoice-reminders#4"]);
		const listed = [
			...(lists?.queue ?? []),
			...(lists?.unattended ?? []).flatMap((group) => group.rows),
		].map(phaseOf);
		expect(listed).not.toContain("261209-invoice-reminders/F4");
	});

	test("a phase that waits on the user stands under what waits on them, not here", () => {
		const { now, lists } = overview(ready(READ_ONLY_BOARD));
		const listed = [
			...(lists?.queue ?? []),
			...(lists?.unattended ?? []).flatMap((group) => group.rows),
		].map(phaseOf);
		expect(listed).not.toContain("261205-calendar-sync/F6");
		expect(now.map(({ item }) => item.move.kind)).not.toContain("you");
	});

	test("a phase the planner calls running while its session went quiet is next, with the app's word for it", () => {
		const { now, lists } = overview(ready(READ_ONLY_BOARD));
		expect(now).toEqual([]);
		const quiet = lists?.queue.find(
			(row) => phaseOf(row) === "261209-invoice-reminders/F4",
		);
		expect(quiet?.seen).toBe("quiet");
	});

	test("a phase the planner calls running without any session does not come up by itself", () => {
		const { lists } = overview(ready(READ_ONLY_BOARD), entriesOf(PLANS, []));
		expect(
			lists?.unattended
				.find((group) => group.code === "no-session")
				?.rows.map(phaseOf),
		).toEqual(["261209-invoice-reminders/F4"]);
		expect(lists?.queue.map(phaseOf)).not.toContain(
			"261209-invoice-reminders/F4",
		);
	});

	test("while the plan list has not loaded, no row says the app sees no session", () => {
		const { lists } = plannerOverviewOf({
			board: ready(READ_ONLY_BOARD),
			projectId: HOST_PROJECT,
			entries: [],
			entriesLoaded: false,
			pullRequests: null,
		});
		expect(lists?.unattended.map((group) => group.code)).not.toContain(
			"no-session",
		);
		expect(lists?.queue.map(phaseOf)).toContain("261209-invoice-reminders/F4");
	});

	test("a plan the app does not list is the planner's word, not a missing session", () => {
		const { lists } = overview(
			ready(READ_ONLY_BOARD),
			entriesOf([SEARCH_PLAN], []),
		);
		const invoice = lists?.queue.find(
			(row) => phaseOf(row) === "261209-invoice-reminders/F4",
		);
		expect(invoice?.seen).toBe("planner");
	});

	test("of two phases of one plan that can start, only its first open phase offers the plan's start", () => {
		const both: PlannerPhase[] = READ_ONLY_BOARD.phases.map((item) =>
			item.key === `${PROJECT}/261201-search-index/F2`
				? {
						...item,
						decision: "start",
						reason: { code: "ready", params: { category: "normal" } },
						order: 2,
					}
				: item,
		);
		const { lists } = overview(
			ready({ ...READ_ONLY_BOARD, phases: both } as PlannerBoardData),
		);
		const search = (lists?.queue ?? []).filter(
			(row) => row.phase.planId === "261201-search-index",
		);
		expect(
			search.map((row) => [row.phase.phaseId, offersPlanStart(row)]),
		).toEqual([
			["F1", true],
			["F2", false],
		]);
	});

	test("the queue is in the planner's order, with one waiting phase for each plan", () => {
		const { lists } = overview(ready(READ_ONLY_BOARD));
		expect(lists?.queue.map(phaseOf)).toEqual([
			"261201-search-index/F1",
			"261209-invoice-reminders/F4",
			"261205-calendar-sync/F7",
			"261209-invoice-reminders/F5",
		]);
		expect(lists?.later).toBe(3);
		expect(lists?.startable).toBe(1);
		expect(lists?.hold).toBe(false);
	});

	test("a row carries the app's own plan and phase when its plan list has them", () => {
		const { lists } = overview(ready(READ_ONLY_BOARD));
		const [first] = lists?.queue ?? [];
		expect(first?.entry?.model.plan.title).toBe(SEARCH_PLAN.title);
		expect(first?.item?.phase.n).toBe(1);
		const unknown = lists?.unattended.find(
			(group) => group.code === "files-unknown",
		)?.rows[0];
		expect(unknown?.entry).toBeNull();
	});

	test("what needs the user stands apart, one group for each reason", () => {
		const { lists } = overview(ready(READ_ONLY_BOARD));
		expect(
			lists?.unattended.map((group) => [group.code, group.rows.length]),
		).toEqual([
			["files-unknown", 2],
			["plan-paused", 1],
		]);
	});

	test("with the planner off there are no lists, and what runs now stays", () => {
		const { now, lists } = overview(ready(OFF_BOARD), WORKING);
		expect(lists).toBeNull();
		expect(now).toHaveLength(1);
	});

	test("a board that could not be read gives what runs now only", () => {
		expect(overview({ kind: "loading" }).lists).toBeNull();
		expect(overview({ kind: "unsupported" }, WORKING).now).toHaveLength(1);
	});

	test("the planner's name for a project is not the app's id: another project gets nothing of it", () => {
		const { lists } = overview(ready(READ_ONLY_BOARD), ENTRIES, "other-app");
		expect(lists?.linked).toBe(false);
		expect(lists?.queue).toEqual([]);
		expect(lists?.unattended).toEqual([]);
	});

	test("data that is too old holds the starts back", () => {
		const { lists } = overview(ready(OLD_DATA_BOARD));
		expect(lists?.condition?.kind).toBe("old-data");
		expect(lists?.hold).toBe(true);
	});

	test("a host that does not answer holds the starts back on the last board", () => {
		const { lists } = overview({
			kind: "ready",
			data: READ_ONLY_BOARD,
			unreachable: true,
		});
		expect(lists?.condition).toBeNull();
		expect(lists?.hold).toBe(true);
	});

	test("red pull requests of one cause leave the queue as one", () => {
		const red = (number: number, phase: number) => ({
			number,
			repo: null,
			phases: [phase],
			confirmed: true,
			detail: {
				title: `Phase ${phase}`,
				url: `https://example.test/pull/${number}`,
				state: "open",
				isDraft: false,
				headSha: `${number}`.repeat(10),
				reviewDecision: null,
				checks: [{ name: "unit", status: "failure", url: null }],
				mergedAt: null,
				lastFetchedAt: NOW,
			},
		});
		const entries = entriesOf(
			[{ ...SEARCH_PLAN, pullRequests: [red(11, 1), red(12, 2)] }],
			[],
		);
		const [template] = READ_ONLY_BOARD.phases;
		if (!template?.about) throw new Error("the fixture has no phase");
		const repair = (number: number, n: number) => ({
			...template,
			key: `${PROJECT}/261201-search-index/F${n}`,
			planId: "261201-search-index",
			phaseId: `F${n}`,
			decision: "start" as const,
			reason: { code: "ready" as const, params: { category: "repair" } },
			group: "queue" as const,
			order: n,
			about: {
				...template.about,
				planPath: "plans/261201-search-index/plan.md",
				phaseNumber: n,
				pullRequest: number,
			},
		});
		const board = ready({
			...READ_ONLY_BOARD,
			phases: [repair(11, 1), repair(12, 2)],
			incidents: [
				{
					id: "inc_one",
					projectId: PROJECT,
					state: "open",
					failingStep: "unit",
					numbers: [11, 12],
					cause: "unknown",
					occurrence: 1,
					openedAt: NOW,
					resolvedAt: null,
					diagnosis: "none",
					data: { errorSignature: "Test timed out in 5000ms" },
				},
			],
		} as PlannerBoardData);
		const { lists } = overview(board, entries);
		expect(lists?.sharedNumbers).toEqual([11, 12]);
		expect(lists?.causes).toHaveLength(1);
		expect(lists?.queue).toEqual([]);
	});
});
