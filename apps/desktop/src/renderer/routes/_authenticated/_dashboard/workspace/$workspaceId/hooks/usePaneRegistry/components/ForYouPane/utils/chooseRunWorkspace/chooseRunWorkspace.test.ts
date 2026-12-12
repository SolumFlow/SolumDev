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
	test("the workspace that made the action runs it", () => {
		expect(
			chooseRunWorkspace(action, [
				workspace("main", { type: "local" }),
				workspace("creator"),
			]),
		).toEqual({ own: workspace("creator"), choices: [] });
	});

	test("a gone creator chooses nothing; the project's workspaces are offered", () => {
		const main = workspace("main", { type: "local" });
		const result = chooseRunWorkspace(action, [
			main,
			workspace("creator", { archivedAt: 1 }),
			workspace("elsewhere", { projectId: "p-2" }),
		]);
		expect(result).toEqual({ own: null, choices: [main] });
	});
});
