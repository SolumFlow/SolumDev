export interface RunWorkspaceCandidate {
	id: string;
	name: string;
	type: "local" | "worktree" | "session";
	projectId: string | null;
	archivedAt: number | null;
}

export interface RunWorkspaceChoice {
	/** The workspace that made the action, while it is still there. */
	own: RunWorkspaceCandidate | null;
	/** When it is gone: the project's open workspaces, for the user to pick from. */
	choices: RunWorkspaceCandidate[];
}

/**
 * Where an action's command runs: the workspace that made it. When that one
 * is gone, nothing is chosen for the user; the project's workspaces are offered.
 */
export function chooseRunWorkspace(
	action: { workspaceId: string; projectId: string | null },
	workspaces: RunWorkspaceCandidate[],
): RunWorkspaceChoice {
	const live = workspaces.filter((workspace) => workspace.archivedAt === null);
	const own = live.find((workspace) => workspace.id === action.workspaceId);
	if (own) return { own, choices: [] };
	return {
		own: null,
		choices: live.filter(
			(workspace) =>
				action.projectId !== null && workspace.projectId === action.projectId,
		),
	};
}
