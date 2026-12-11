export interface RunWorkspaceCandidate {
	id: string;
	name: string;
	type: "local" | "worktree" | "session";
	projectId: string | null;
	archivedAt: number | null;
}

/**
 * Where an action's command runs: the workspace that made the action, else the
 * plan's workspace, else the project's main checkout.
 */
export function chooseRunWorkspace(
	action: { workspaceId: string; projectId: string | null },
	planWorkspaceId: string | null,
	workspaces: RunWorkspaceCandidate[],
): RunWorkspaceCandidate | null {
	const live = workspaces.filter((workspace) => workspace.archivedAt === null);
	const byId = (id: string | null) =>
		id ? live.find((workspace) => workspace.id === id) : undefined;
	return (
		byId(action.workspaceId) ??
		byId(planWorkspaceId) ??
		live.find(
			(workspace) =>
				workspace.type === "local" &&
				action.projectId !== null &&
				workspace.projectId === action.projectId,
		) ??
		null
	);
}
