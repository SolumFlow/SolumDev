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
	expect(result?.sessions).toEqual([
		{ workspaceId: "ws-1", name: "feature", statusFile: true },
	]);
	expect(result?.phases[1]?.session).toEqual({
		workspaceId: "ws-1",
		name: "feature",
	});
	expect(result?.phases[0]?.session).toBeUndefined();
});

test("a session that names its plan differently is only a suggestion for the plan its issue points to", () => {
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
	expect(merged.get("a")?.phases[1]?.session).toBeUndefined();
	expect(merged.get("a")?.sessions).toHaveLength(0);
	expect(merged.get("a")?.suggestedSessions).toEqual([
		{ workspaceId: "ws-1", name: "estimate" },
	]);
	expect(merged.get("b")?.suggestedSessions).toHaveLength(0);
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

test("a workspace that only holds another plan's files never becomes its session", () => {
	const plate = plan("plate", ["pending"]);
	const merged = mergePlanSources(
		new Map([
			["plate", plate],
			["ai", plan("ai", ["pending"])],
		]),
		[
			{
				workspaceId: "ws-ai",
				name: "AI",
				branch: "sol-3129-ai",
				plans: new Map([["plate", plate]]),
				session: { plan: "ai", phase: 1 },
			},
			{
				workspaceId: "ws-plate",
				name: "Plate",
				branch: "sol-3079",
				plans: new Map(),
				session: { plan: "plate", phase: 1 },
			},
		],
	);
	expect(merged.get("plate")?.sessions).toEqual([
		{ workspaceId: "ws-plate", name: "Plate", statusFile: true },
	]);
	expect(merged.get("plate")?.suggestedSessions).toEqual([]);
	expect(
		merged.get("plate")?.workspaces.map((item) => [item.name, item.link]),
	).toEqual([
		["AI", "files"],
		["Plate", "session"],
	]);
});

test("two plans with the same title leave a session that names that title unlinked", () => {
	const merged = mergePlanSources(
		new Map([
			["one", { ...plan("one", ["pending"]), title: "Offer" }],
			["two", { ...plan("two", ["pending"]), title: "Offer" }],
		]),
		[
			{
				workspaceId: "ws-1",
				name: "offer",
				plans: new Map(),
				session: { plan: "Offer", phase: 1 },
			},
		],
	);
	expect(merged.get("one")?.sessions).toEqual([]);
	expect(merged.get("two")?.sessions).toEqual([]);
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
		{
			workspaceId: "ws-session",
			name: "session",
			mergedIntoBase: false,
			link: "session",
		},
	]);
	expect(merged.get("b")?.workspaces).toEqual([
		{
			workspaceId: "ws-branch",
			name: "branch",
			mergedIntoBase: true,
			link: "branch",
		},
	]);
	expect(merged.get("c")?.workspaces).toEqual([
		{
			workspaceId: "ws-files",
			name: "files",
			mergedIntoBase: null,
			link: "files",
		},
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

test("two terminals of one workspace on two plans each join their own plan", () => {
	const first = { agentId: "claude", launchId: "first", startedAt: 1 };
	const second = { agentId: "claude", launchId: "second", startedAt: 2 };
	const merged = mergePlanSources(
		new Map([
			["plate", plan("plate", ["completed", "pending"])],
			["ai", plan("ai", ["pending"])],
		]),
		[
			{
				workspaceId: "ws-1",
				name: "Both",
				plans: new Map(),
				terminals: [
					{ terminalId: "t-1", agent: first, plan: "plate", phase: 2 },
					{ terminalId: "t-2", agent: second, plan: "Plan ai", phase: 1 },
				],
			},
		],
	);
	expect(merged.get("plate")?.sessions).toEqual([
		{
			workspaceId: "ws-1",
			name: "Both",
			statusFile: false,
			terminals: [{ terminalId: "t-1", agent: first, phase: 2 }],
		},
	]);
	expect(merged.get("plate")?.phases[1]?.session?.workspaceId).toBe("ws-1");
	expect(
		merged.get("ai")?.sessions[0]?.terminals?.map((item) => item.terminalId),
	).toEqual(["t-2"]);
	expect(merged.get("ai")?.workspaces[0]?.link).toBe("session");
});
