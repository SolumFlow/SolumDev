import { describe, expect, test } from "bun:test";
import {
	type ActionInput,
	buildForYouModel,
	type PlanInput,
	type QuestionSetInput,
} from "./buildForYouModel";

function plan(
	key: string,
	statuses: string[],
	extra: Partial<PlanInput> = {},
): PlanInput {
	return {
		key,
		title: `Plan ${key}`,
		description: null,
		status: "in-progress",
		created: "2026-12-01",
		updated: null,
		phases: statuses.map((status, index) => ({
			n: index + 1,
			title: `Phase ${index + 1}`,
			status,
		})),
		sessions: [],
		...extra,
	};
}

function action(id: string, extra: Partial<ActionInput> = {}): ActionInput {
	return {
		id,
		title: `Action ${id}`,
		status: "open",
		ready: true,
		createdAt: 100,
		workspaceId: "ws-1",
		...extra,
	};
}

const question = (id: string, workspaceId: string): QuestionSetInput => ({
	id,
	workspaceId,
	askedAt: 50,
	questions: [{}],
});

describe("buildForYouModel", () => {
	test("gives each phase its state and counts what waits on the user", () => {
		const model = buildForYouModel(
			[
				plan("a", ["completed", "in-progress", "pending", "pending"], {
					sessions: [{ workspaceId: "ws-a", name: "feature" }],
				}),
			],
			[
				action("blocker", { plan: "a", blocksPhases: [3], minutes: 5 }),
				action("later", { plan: "a", ready: false, waitsFor: "release" }),
			],
			[],
		);
		const [only] = model.plans;
		expect(only?.phases.map((phase) => phase.state)).toEqual([
			"done",
			"running",
			"you",
			"later",
		]);
		expect(only?.doneCount).toBe(1);
		expect(only?.waitingCount).toBe(1);
		expect(model.waitingCount).toBe(1);
		expect(model.quickCount).toBe(1);
		expect(model.first.map((thing) => thing.id)).toEqual(["blocker"]);
	});

	test("a phase a session works on runs, even while its file still says pending", () => {
		const model = buildForYouModel(
			[
				{
					...plan("a", ["completed", "pending", "pending"]),
					phases: [
						{ n: 1, title: "Phase 1", status: "completed" },
						{
							n: 2,
							title: "Phase 2",
							status: "pending",
							session: { workspaceId: "ws-a", name: "estimate" },
						},
						{ n: 3, title: "Phase 3", status: "pending" },
					],
				},
			],
			[],
			[],
		);
		expect(model.plans[0]?.phases.map((phase) => phase.state)).toEqual([
			"done",
			"running",
			"later",
		]);
		expect(model.plans[0]?.phases[1]?.sessionName).toBe("estimate");
	});

	test("puts a session's questions under its plan and phase", () => {
		const model = buildForYouModel(
			[
				plan("a", ["completed", "in-progress"], {
					phases: [
						{ n: 1, title: "One", status: "completed" },
						{
							n: 2,
							title: "Two",
							status: "in-progress",
							session: { workspaceId: "ws-a", name: "feature" },
						},
					],
					sessions: [{ workspaceId: "ws-a", name: "feature" }],
				}),
			],
			[],
			[question("q-1", "ws-a"), question("q-2", "ws-elsewhere")],
		);
		expect(model.plans[0]?.questionSets.map((set) => set.id)).toEqual(["q-1"]);
		expect(model.plans[0]?.phases[1]?.state).toBe("you");
		expect(model.looseQuestionSets.map((set) => set.id)).toEqual(["q-2"]);
		expect(model.waitingCount).toBe(2);
	});

	test("an action for an unknown plan is loose, and waiting plans come first", () => {
		const model = buildForYouModel(
			[plan("quiet", ["pending"]), plan("waits", ["pending"])],
			[action("x", { plan: "waits" }), action("y", { plan: "missing" })],
			[],
		);
		expect(model.plans.map((entry) => entry.plan.key)).toEqual([
			"waits",
			"quiet",
		]);
		expect(model.looseActions.map((entry) => entry.id)).toEqual(["y"]);
		expect(model.waitingPlanCount).toBe(1);
	});
});
