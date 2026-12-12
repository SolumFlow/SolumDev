import { expect, test } from "bun:test";
import { buildPlansFromFiles, type PlanRecord } from "./build-plans-from-files";
import { isPlanFinished, mergePlanSources } from "./merge-plan-sources";

function plan(key: string, statuses: string[]): PlanRecord {
	return {
		key,
		title: `Plan ${key}`,
		description: null,
		status: "in-progress",
		created: null,
		updated: null,
		branch: null,
		phases: statuses.map((status, index) => ({
			n: index + 1,
			title: `Phase ${index + 1}`,
			status,
			file: `plans/${key}/phase-0${index + 1}.md`,
		})),
	};
}

test("a phase ticked in a worktree wins over the base branch", () => {
	const merged = mergePlanSources(
		new Map([["a", plan("a", ["completed", "pending"])]]),
		[
			{
				workspaceId: "ws-1",
				name: "feature",
				plans: new Map([["a", plan("a", ["completed", "completed"])]]),
			},
		],
	);
	const result = merged.get("a");
	expect(result?.phases.map((phase) => phase.status)).toEqual([
		"completed",
		"completed",
	]);
	expect(result?.sourceWorkspaceId).toBe("ws-1");
});

test("a worktree that lags behind does not undo a finished phase", () => {
	const merged = mergePlanSources(new Map([["a", plan("a", ["completed"])]]), [
		{
			workspaceId: "ws-1",
			name: "old",
			plans: new Map([["a", plan("a", ["pending"])]]),
		},
	]);
	expect(merged.get("a")?.phases[0]?.status).toBe("completed");
});

test("a session is linked to its plan by title and to its current phase", () => {
	const merged = mergePlanSources(
		new Map([["a", plan("a", ["completed", "in-progress"])]]),
		[
			{
				workspaceId: "ws-1",
				name: "feature",
				plans: new Map(),
				session: { plan: "plan A", phase: 2 },
			},
		],
	);
	const result = merged.get("a");
	expect(result?.sessions).toEqual([{ workspaceId: "ws-1", name: "feature" }]);
	expect(result?.phases[1]?.session).toEqual({
		workspaceId: "ws-1",
		name: "feature",
	});
	expect(result?.phases[0]?.session).toBeUndefined();
});

test("a session that names its plan differently still runs the phase it names", () => {
	const merged = mergePlanSources(
		new Map([
			["a", { ...plan("a", ["completed", "pending"]), issue: "SOL-3308" }],
			["b", { ...plan("b", ["pending"]), issue: "SOL-1" }],
		]),
		[
			{
				workspaceId: "ws-1",
				name: "estimate",
				branch: "ascensie/sol-3308-estimate-build",
				plans: new Map(),
				session: { plan: "Estimate: contact persons", phase: 2 },
			},
		],
	);
	expect(merged.get("a")?.phases[1]?.session).toEqual({
		workspaceId: "ws-1",
		name: "estimate",
	});
	expect(merged.get("a")?.sessions).toHaveLength(1);
	expect(merged.get("b")?.sessions).toHaveLength(0);
});

test("with two plans in a workspace and an unknown name, no phase is claimed", () => {
	const merged = mergePlanSources(
		new Map([
			["a", plan("a", ["pending"])],
			["b", plan("b", ["pending"])],
		]),
		[
			{
				workspaceId: "ws-1",
				name: "mixed",
				branch: "mixed-work",
				plans: new Map([
					["a", plan("a", ["pending"])],
					["b", plan("b", ["pending"])],
				]),
				session: { plan: "Something else", phase: 1 },
			},
		],
	);
	expect(merged.get("a")?.phases[0]?.session).toBeUndefined();
	expect(merged.get("b")?.phases[0]?.session).toBeUndefined();
});

test("a plan is finished when its status says so or every phase is", () => {
	expect(isPlanFinished(plan("a", ["completed", "cancelled"]))).toBe(true);
	expect(
		isPlanFinished({ ...plan("a", ["pending"]), status: "completed" }),
	).toBe(true);
	expect(isPlanFinished(plan("a", ["completed", "pending"]))).toBe(false);
	expect(isPlanFinished(plan("a", []))).toBe(false);
});

test("a workspace belongs to a plan by its session, its changed files or its branch", () => {
	const merged = mergePlanSources(
		new Map([
			["a", plan("a", ["in-progress"])],
			["b", { ...plan("b", ["completed"]), branch: "feature-b" }],
			["c", plan("c", ["pending"])],
		]),
		[
			{
				workspaceId: "ws-session",
				name: "session",
				mergedIntoBase: false,
				plans: new Map(),
				session: { plan: "Plan a", phase: 1 },
			},
			{
				workspaceId: "ws-branch",
				name: "branch",
				branch: "ascensie/feature-b",
				mergedIntoBase: true,
				plans: new Map(),
			},
			{
				workspaceId: "ws-files",
				name: "files",
				plans: new Map([["c", plan("c", ["in-progress"])]]),
			},
		],
	);
	expect(merged.get("a")?.workspaces).toEqual([
		{ workspaceId: "ws-session", name: "session", mergedIntoBase: false },
	]);
	expect(merged.get("b")?.workspaces).toEqual([
		{ workspaceId: "ws-branch", name: "branch", mergedIntoBase: true },
	]);
	expect(merged.get("c")?.workspaces).toEqual([
		{ workspaceId: "ws-files", name: "files", mergedIntoBase: null },
	]);
});

test("statuses written as in_progress or complete read as the ones they mean", () => {
	const plans = buildPlansFromFiles([
		{
			path: "plans/261110-events/plan.md",
			content: '---\ntitle: "Events"\nstatus: in_progress\n---\n',
		},
		{
			path: "plans/261110-events/phase-01-types.md",
			content: "---\nphase: 1\nstatus: Complete\n---\n",
		},
	]);
	const events = plans.get("261110-events");
	expect(events?.status).toBe("in-progress");
	expect(events?.phases[0]?.status).toBe("completed");
	expect(events && isPlanFinished(events)).toBe(true);
});
