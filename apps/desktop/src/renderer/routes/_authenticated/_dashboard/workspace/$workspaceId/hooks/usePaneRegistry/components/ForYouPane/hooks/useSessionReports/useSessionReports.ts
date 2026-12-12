import type { AppRouter } from "@superset/host-service";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { inferRouterOutputs } from "@trpc/server";
import { useCallback, useMemo } from "react";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";

type RouterOutputs = inferRouterOutputs<AppRouter>;
export type SessionReport =
	RouterOutputs["sessionReports"]["list"]["reports"][number];

/** A report arrives about once a day; its notification is the fast path. */
const REFRESH_MS = 30_000;

/** The reports sessions wrote for the user in this project, newest first. */
export function useSessionReports(projectId: string | null) {
	const { activeHostUrl } = useLocalHostService();
	const queryClient = useQueryClient();
	const queryKey = useMemo(
		() => ["session-reports", activeHostUrl, projectId],
		[activeHostUrl, projectId],
	);
	const client = useCallback(() => {
		if (!activeHostUrl) throw new Error("The host service does not answer");
		return getHostServiceClientByUrl(activeHostUrl).sessionReports;
	}, [activeHostUrl]);
	const { data } = useQuery({
		queryKey,
		enabled: !!activeHostUrl && !!projectId,
		queryFn: async () => {
			try {
				return await client().list.query({ projectId: projectId ?? "" });
			} catch (error) {
				// A host from before reports knows no such router: there are none.
				if (/No procedure found/.test(String(error))) return { reports: [] };
				throw error;
			}
		},
		refetchInterval: REFRESH_MS,
		placeholderData: (previous, previousQuery) =>
			previousQuery?.queryKey[2] === projectId ? previous : undefined,
	});

	const markRead = useCallback(
		async (id: string) => {
			await client().markRead.mutate({ id });
			await queryClient.invalidateQueries({ queryKey });
		},
		[client, queryClient, queryKey],
	);
	const reply = useCallback(
		async (id: string, undo: string[], text: string) => {
			try {
				return await client().reply.mutate({ id, undo, text });
			} finally {
				await queryClient.invalidateQueries({ queryKey });
			}
		},
		[client, queryClient, queryKey],
	);

	return useMemo(
		() => ({ reports: data?.reports ?? [], markRead, reply }),
		[data, markRead, reply],
	);
}

export type SessionReports = ReturnType<typeof useSessionReports>;
