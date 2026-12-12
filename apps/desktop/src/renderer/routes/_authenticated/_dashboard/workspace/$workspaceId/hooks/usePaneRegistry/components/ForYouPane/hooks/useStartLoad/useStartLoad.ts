import { useMemo } from "react";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { useAccessibleWorkspaces } from "renderer/routes/_authenticated/_dashboard/workspaces/hooks/useAccessibleWorkspaces";
import { type StartLoad, startLoad } from "../../utils/startLoad";

const MACHINE_LOAD_REFETCH_MS = 30_000;

/** Working sessions on this Mac and its load, for a warning under a start button. */
export function useStartLoad(): StartLoad {
	const { all } = useAccessibleWorkspaces({ liveState: "status" });
	const { data } = electronTrpc.resourceMetrics.getMachineLoad.useQuery(
		undefined,
		{ refetchInterval: MACHINE_LOAD_REFETCH_MS },
	);
	const working = all.filter(
		(workspace) =>
			workspace.hostType === "local-device" &&
			workspace.agentStatus === "working",
	).length;
	return useMemo(() => startLoad(working, data ?? null), [working, data]);
}
