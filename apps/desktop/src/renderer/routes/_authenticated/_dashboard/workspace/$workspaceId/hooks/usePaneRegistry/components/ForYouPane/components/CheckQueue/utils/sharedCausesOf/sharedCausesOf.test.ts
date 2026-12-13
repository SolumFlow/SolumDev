import { describe, expect, test } from "bun:test";
import type {
	PlannerBoardData,
	PlannerBoardState,
} from "../../../../hooks/usePlannerBoard";
import { READ_ONLY_BOARD } from "../../../PlannerBoard/fixtures";
import { sharedCausesOf } from "./sharedCausesOf";

type Incident = PlannerBoardData["incidents"][number];

const incident = (over: Partial<Incident> = {}): Incident => ({
	id: "inc_one",
	projectId: "shop",
	state: "open",
	failingStep: "unit",
	numbers: [14, 11, 12],
	cause: "unknown",
	occurrence: 1,
	openedAt: 1_000,
	resolvedAt: null,
	diagnosis: "none",
	data: { errorSignature: "Test timed out in 5000ms" },
	...over,
});

const board = (
	incidents: Incident[],
	over: Partial<PlannerBoardData> = {},
): PlannerBoardState => ({
	kind: "ready",
	data: {
		...READ_ONLY_BOARD,
		projectIds: ["shop"],
		incidents,
		...over,
	} as PlannerBoardData,
});

const RED = new Set([11, 12, 14]);

describe("sharedCausesOf", () => {
	test("an open incident with two or more red pull requests is one cause", () => {
		expect(sharedCausesOf(board([incident()]), "shop", RED)).toEqual([
			{
				id: "inc_one",
				numbers: [11, 12, 14],
				failingStep: "unit",
				errorSignature: "Test timed out in 5000ms",
				cause: null,
				openedAt: 1_000,
				diagnosis: "none",
			},
		]);
	});

	test("it counts only the pull requests that are still red here", () => {
		const [cause] = sharedCausesOf(
			board([incident()]),
			"shop",
			new Set([11, 14]),
		);
		expect(cause?.numbers).toEqual([11, 14]);
	});

	test("with one red pull request left there is no shared cause", () => {
		expect(sharedCausesOf(board([incident()]), "shop", new Set([12]))).toEqual(
			[],
		);
	});

	test("a resolved incident and an incident of another project give none", () => {
		const incidents = [
			incident({ state: "resolved", resolvedAt: 2_000 }),
			incident({ id: "inc_two", projectId: "blog" }),
		];
		expect(sharedCausesOf(board(incidents), "shop", RED)).toEqual([]);
	});

	test("a simulation shows example incidents only, so it gives none", () => {
		expect(
			sharedCausesOf(board([incident()], { simulation: true }), "shop", RED),
		).toEqual([]);
	});

	test("a board that is not there gives none", () => {
		expect(sharedCausesOf({ kind: "unsupported" }, "shop", RED)).toEqual([]);
		expect(sharedCausesOf({ kind: "loading" }, "shop", RED)).toEqual([]);
	});

	test("a found cause and a started diagnosis come through", () => {
		const [cause] = sharedCausesOf(
			board([incident({ cause: "The disk is full", diagnosis: "started" })]),
			"shop",
			RED,
		);
		expect(cause?.cause).toBe("The disk is full");
		expect(cause?.diagnosis).toBe("started");
	});
});
