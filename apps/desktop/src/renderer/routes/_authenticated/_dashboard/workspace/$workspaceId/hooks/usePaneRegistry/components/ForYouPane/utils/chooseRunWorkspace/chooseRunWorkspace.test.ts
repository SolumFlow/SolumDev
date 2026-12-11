import { describe, expect, test } from "bun:test";
import {
	chooseRunWorkspace,
	type RunWorkspaceCandidate,
} from "./chooseRunWorkspace";

const workspace = (
	id: string,
	extra: Partial<RunWorkspaceCandidate> = {},
): RunWorkspaceCandidate => ({
	id,
	name: id,
	type: "worktree",
	projectId: "p-1",
	archivedAt: null,
	...extra,
});

const action = { workspaceId: "creator", projectId: "p-1" };

describe("chooseRunWorkspace", () => {
	test("the workspace that made the action comes first", () => {
		expect(
			chooseRunWorkspace(action, "plan", [
				workspace("main", { type: "local" }),
				workspace("plan"),
				workspace("creator"),
			])?.id,
		).toBe("creator");
	});

	test("a gone creator falls back to the plan's workspace, then the main checkout", () => {
		const main = workspace("main", { type: "local" });
		const archived = workspace("creator", { archivedAt: 1 });
		expect(
			chooseRunWorkspace(action, "plan", [main, archived, workspace("plan")])
				?.id,
		).toBe("plan");
		expect(chooseRunWorkspace(action, "plan", [main, archived])?.id).toBe(
			"main",
		);
		expect(
			chooseRunWorkspace(action, null, [
				workspace("other-main", { type: "local", projectId: "p-2" }),
			]),
		).toBeNull();
	});
});
