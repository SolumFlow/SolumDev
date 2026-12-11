import { describe, expect, test } from "bun:test";
import { type ActionInput, buildForYouModel } from "../buildForYouModel";
import { roadToDone } from "./roadToDone";

const action = (id: string, extra: Partial<ActionInput>): ActionInput => ({
	id,
	title: id,
	status: "open",
	ready: true,
	createdAt: 0,
	workspaceId: "ws-1",
	plan: "a",
	...extra,
});

describe("roadToDone", () => {
	test("an action comes right before the phase it holds back, a release wait last", () => {
		const [model] = buildForYouModel(
			[
				{
					key: "a",
					title: "A",
					description: null,
					status: "in-progress",
					created: null,
					updated: null,
					phases: [
						{ n: 1, title: "One", status: "completed" },
						{ n: 2, title: "Two", status: "in-progress" },
						{ n: 3, title: "Three", status: "pending" },
					],
					sessions: [],
				},
			],
			[
				action("unblock", { blocksPhases: [3] }),
				action("publish", { ready: false, waitsFor: "release" }),
			],
			[],
		).plans;
		if (!model) throw new Error("no plan");

		const steps = roadToDone(model).map((step) => {
			if (step.kind === "action") return `you:${step.action.id}`;
			if (step.kind === "phase") return `${step.actor}:${step.phase.n}`;
			if (step.kind === "wait") return `${step.actor}:${step.label}`;
			return step.kind;
		});

		expect(steps).toEqual([
			"session:2",
			"you:unblock",
			"later:3",
			"release:release",
			"you:publish",
			"done",
		]);
	});
});
