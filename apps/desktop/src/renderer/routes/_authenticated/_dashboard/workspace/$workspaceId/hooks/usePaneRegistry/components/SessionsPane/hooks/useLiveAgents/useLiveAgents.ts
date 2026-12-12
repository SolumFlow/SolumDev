import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { hostQueryFn } from "renderer/lib/hostQueryFn";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import type { LiveAgent } from "../../utils/agentSessions";

const LIVE_AGENTS_REFETCH_MS = 5_000;

/**
 * Every agent that runs on this Mac now, with the start that identifies it.
 * Null until the host answered: "nobody runs" and "not known" differ.
 */
export function useLiveAgents(): LiveAgent[] | null {
	const { activeHostUrl } = useLocalHostService();
	const { data } = useQuery({
		queryKey: ["live-agents", activeHostUrl],
		enabled: Boolean(activeHostUrl),
		queryFn: hostQueryFn(activeHostUrl, (url, { signal }) =>
			getHostServiceClientByUrl(url).terminalAgents.list.query(undefined, {
				signal,
			}),
		),
		refetchInterval: LIVE_AGENTS_REFETCH_MS,
		staleTime: LIVE_AGENTS_REFETCH_MS / 2,
	});
	return useMemo(
		() =>
			data
				?.filter((binding) => binding.endedAt === undefined)
				.map((binding) => ({
					workspaceId: binding.workspaceId,
					terminalId: binding.terminalId,
					agentId: binding.agentId,
					...(binding.launchId ? { launchId: binding.launchId } : {}),
					startedAt: binding.startedAt,
				})) ?? null,
		[data],
	);
}
