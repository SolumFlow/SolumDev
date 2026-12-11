import type { AppRouter } from "@superset/host-service";
import { useQuery } from "@tanstack/react-query";
import type { inferRouterOutputs } from "@trpc/server";
import { useMemo } from "react";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";

type RouterOutputs = inferRouterOutputs<AppRouter>;
export type WorkspaceSessionStatus =
	RouterOutputs["sessionStatus"]["getAll"]["workspaces"][number];

/** A safety net: the host reports a changed status file as it happens. */
const SESSION_STATUS_REFETCH_INTERVAL_MS = 60_000;

export type SessionStatusState = "loading" | "ready" | "unavailable";

/** Status files and worktree counts per workspace, polled while mounted. */
export function useSessionStatus(
	hostUrl: string | null,
	workspaceIds: string[],
): {
	statuses: Map<string, WorkspaceSessionStatus>;
	state: SessionStatusState;
} {
	const sortedIds = useMemo(() => [...workspaceIds].sort(), [workspaceIds]);
	const { data, isError } = useQuery({
		queryKey: ["session-status", hostUrl, sortedIds] as const,
		enabled: !!hostUrl && sortedIds.length > 0,
		queryFn: () => {
			if (!hostUrl) return { workspaces: [] };
			return getHostServiceClientByUrl(hostUrl).sessionStatus.getAll.query({
				workspaceIds: sortedIds,
			});
		},
		refetchInterval: SESSION_STATUS_REFETCH_INTERVAL_MS,
		placeholderData: (previous) => previous,
	});
	const statuses = useMemo(
		() =>
			new Map(
				(data?.workspaces ?? []).map((status) => [status.workspaceId, status]),
			),
		[data],
	);
	const state: SessionStatusState =
		!hostUrl || isError
			? "unavailable"
			: data || sortedIds.length === 0
				? "ready"
				: "loading";
	return { statuses, state };
}
