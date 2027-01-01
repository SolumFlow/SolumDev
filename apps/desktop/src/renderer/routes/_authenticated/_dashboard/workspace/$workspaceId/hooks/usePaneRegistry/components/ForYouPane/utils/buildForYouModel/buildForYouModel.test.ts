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

const mockUp = (
	id: string,
	workspaceId: string,
	askedAt = 50,
): QuestionSetInput => ({
	id,
	workspaceId,
	askedAt,
	questions: [{}],
	source: "dialog",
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
		expect(model.actions.map((item) => item.action.id)).toEqual(["blocker"]);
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

	test("a phase works only when its session's agent works now", () => {
		const plans = [
			plan("a", ["in-progress", "in-progress"], {
				phases: [
					{
						n: 1,
						title: "One",
						status: "in-progress",
						session: { workspaceId: "ws-busy", name: "import" },
					},
					{
						n: 2,
						title: "Two",
						status: "in-progress",
						session: { workspaceId: "ws-still", name: "export" },
					},
				],
			}),
		];
		const model = buildForYouModel(
			plans,
			[],
			[],
			undefined,
			new Set(["ws-busy"]),
		);
		const [busy, still] = model.plans[0]?.phases ?? [];
		expect(busy?.sessionWorking).toBe(true);
		expect(still?.sessionWorking).toBe(false);
		expect(still?.status.next).toMatchObject({
			owner: "session",
			signal: { kind: "session", name: "export", working: false },
		});
		expect(
			buildForYouModel(plans, [], []).plans[0]?.phases[0]?.sessionWorking,
		).toBe(false);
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
			[mockUp("q-1", "ws-a"), mockUp("q-2", "ws-elsewhere")],
		);
		expect(model.plans[0]?.questionSets.map((set) => set.id)).toEqual(["q-1"]);
		expect(model.plans[0]?.phases[1]?.state).toBe("you");
		expect(model.looseQuestionSets.map((set) => set.id)).toEqual(["q-2"]);
		expect(model.waitingCount).toBe(2);
	});

	test("one number for what waits: each ready action and each asking session once", () => {
		const fourQuestions: QuestionSetInput = {
			...mockUp("q-four", "ws-a"),
			questions: [{}, {}, {}, {}],
		};
		const model = buildForYouModel(
			[
				plan("a", ["in-progress"], {
					sessions: [{ workspaceId: "ws-a", name: "feature" }],
				}),
			],
			[
				action("now", { plan: "a" }),
				action("loose-now", { plan: "missing" }),
				action("after-release", { plan: "a", ready: false, waitsFor: "x" }),
				action("loose-later", { ready: false, waitsFor: "y" }),
				action("closed", { plan: "a", status: "done" }),
			],
			[fourQuestions, mockUp("q-one", "ws-elsewhere")],
		);
		expect(model.mockUps.map((item) => item.set.id)).toEqual([
			"q-four",
			"q-one",
		]);
		expect(model.actions.map((item) => item.action.id)).toEqual([
			"now",
			"loose-now",
		]);
		expect(model.waitingCount).toBe(4);
		expect(model.plans[0]?.waitingCount).toBe(2);
		expect(model.laterActions.map((item) => item.action.id)).toEqual([
			"after-release",
			"loose-later",
		]);
	});

	test("lists the newest first, whatever its date or the phases it blocks", () => {
		const model = buildForYouModel(
			[plan("a", ["pending", "pending"])],
			[
				action("old-and-urgent", {
					plan: "a",
					createdAt: 1,
					due: "2026-12-02",
					blocksPhases: [1, 2],
				}),
				action("new", { createdAt: 3 }),
				action("middle", { createdAt: 2 }),
				action("later-old", { createdAt: 4, ready: false }),
				action("later-new", { createdAt: 5, ready: false }),
			],
			[mockUp("m-old", "ws-1", 10), mockUp("m-new", "ws-2", 20)],
		);
		expect(model.mockUps.map((item) => item.set.id)).toEqual([
			"m-new",
			"m-old",
		]);
		expect(model.actions.map((item) => item.action.id)).toEqual([
			"new",
			"middle",
			"old-and-urgent",
		]);
		expect(model.laterActions.map((item) => item.action.id)).toEqual([
			"later-new",
			"later-old",
		]);
	});

	test("a card from before question windows is no mock-up and is not counted", () => {
		const { source: _source, ...card } = mockUp("card", "ws-1");
		const model = buildForYouModel(
			[plan("a", ["in-progress"])],
			[],
			[{ ...card, reported: { plan: "a", phase: 1 } }],
		);
		expect(model.mockUps).toEqual([]);
		expect(model.waitingCount).toBe(0);
		expect(model.oldQuestions).toMatchObject([
			{ set: { id: "card" }, planKey: "a", planTitle: "Plan a" },
		]);
		expect(model.plans[0]?.phases[0]?.state).toBe("you");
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

test("a question keeps the plan and phase it was asked in when the session moves on", () => {
	const plate = {
		key: "plate",
		title: "Plate",
		description: null,
		status: "in-progress",
		created: null,
		updated: null,
		phases: [
			{ n: 12, title: "Twelve", status: "in-progress" },
			{
				n: 13,
				title: "Thirteen",
				status: "in-progress",
				session: { workspaceId: "ws-1", name: "plate" },
			},
		],
		sessions: [{ workspaceId: "ws-1", name: "plate" }],
	};
	const other = {
		...plate,
		key: "offer",
		title: "Offer",
		phases: [],
		sessions: [],
	};
	const model = buildForYouModel(
		[plate, other],
		[],
		[
			{
				id: "q-1",
				workspaceId: "ws-1",
				askedAt: 1,
				questions: [{}],
				reported: { plan: "Plate", phase: 12 },
			},
			{
				id: "q-2",
				workspaceId: "ws-1",
				askedAt: 2,
				questions: [{}],
				reported: { plan: "offer", phase: null },
			},
		],
	);
	const plateModel = model.plans.find((plan) => plan.plan.key === "plate");
	expect(plateModel?.questionSets.map((set) => set.id)).toEqual(["q-1"]);
	expect(plateModel?.phases.map((phase) => phase.state)).toEqual([
		"you",
		"running",
	]);
	expect(
		model.plans
			.find((plan) => plan.plan.key === "offer")
			?.questionSets.map((set) => set.id),
	).toEqual(["q-2"]);
});

test("a phase waits for a later phase that its file calls done while its PR is open", () => {
	const plan = {
		key: "plate",
		title: "Plate",
		description: null,
		status: "in-progress",
		created: null,
		updated: null,
		phases: [
			{ n: 1, title: "One", status: "in-progress", dependencies: [4] },
			{ n: 4, title: "Four", status: "completed" },
		],
		sessions: [],
		pullRequests: [
			{
				number: 9,
				repo: null,
				phases: [4],
				confirmed: true,
				detail: {
					title: "Four",
					url: "https://github.com/x/9",
					state: "open",
					isDraft: false,
					headSha: "abcdef1234",
					reviewDecision: null,
					checks: [],
					mergedAt: null,
					lastFetchedAt: null,
				},
			},
		],
	};
	const [model] = buildForYouModel([plan], [], []).plans;
	expect(model?.phases[0]?.status.signals).toContainEqual({
		kind: "dependency",
		phase: 4,
	});
	expect(model?.phases[1]?.status.progress).toBe("review");
});

test("parked questions do not count as waiting in their plan", () => {
	const asked = (id: string, parkedAt?: number) => ({
		id,
		workspaceId: "ws-a",
		askedAt: 1,
		questions: [{}, {}],
		reported: { plan: "a", phase: 1 },
		...(parkedAt === undefined ? {} : { parkedAt }),
	});
	const model = buildForYouModel(
		[plan("a", ["in-progress"])],
		[],
		[asked("now"), asked("parked", 5)],
	);
	expect(model.quickCount).toBe(2);
	expect(model.plans[0]?.waitingCount).toBe(1);
	expect(model.plans[0]?.questionSets).toHaveLength(2);
});
