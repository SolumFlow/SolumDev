import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo } from "react";
import { getHostEventBus } from "renderer/lib/host-event-bus";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";

const FALLBACK_REFETCH_MS = 60_000;

function planMarksQueryKey(hostUrl: string | null, projectId: string | null) {
	return ["plan-marks", hostUrl, projectId] as const;
}

/** The plans the user marked as done in the app, by folder. */
export function usePlanMarks(projectId: string | null): {
	marked: ReadonlySet<string>;
	set: (plan: string) => Promise<void>;
	clear: (plan: string) => Promise<void>;
} {
	const { activeHostUrl } = useLocalHostService();
	const queryClient = useQueryClient();
	const queryKey = planMarksQueryKey(activeHostUrl, projectId);
	const { data } = useQuery({
		queryKey,
		enabled: !!activeHostUrl && !!projectId,
		queryFn: async () => {
			if (!activeHostUrl || !projectId) return { marks: [] };
			try {
				return await getHostServiceClientByUrl(
					activeHostUrl,
				).planMarks.list.query({ projectId });
			} catch (error) {
				// A host from before plan marks knows no such router: none are marked.
				if (/No procedure found/.test(String(error))) return { marks: [] };
				throw error;
			}
		},
		refetchInterval: FALLBACK_REFETCH_MS,
		placeholderData: (previous) => previous,
	});

	useEffect(() => {
		if (!activeHostUrl || !projectId) return;
		const bus = getHostEventBus(activeHostUrl);
		const removeListener = bus.on("plan-marks:changed", projectId, () => {
			void queryClient.invalidateQueries({
				queryKey: planMarksQueryKey(activeHostUrl, projectId),
			});
		});
		const releaseBus = bus.retain();
		return () => {
			removeListener();
			releaseBus();
		};
	}, [activeHostUrl, projectId, queryClient]);

	const marked = useMemo(
		() => new Set((data?.marks ?? []).map((mark) => mark.plan)),
		[data],
	);
	const change = useCallback(
		async (plan: string, how: "set" | "clear") => {
			if (!activeHostUrl || !projectId) return;
			const marks = getHostServiceClientByUrl(activeHostUrl).planMarks;
			await (how === "set" ? marks.set : marks.clear).mutate({
				projectId,
				plan,
			});
			await queryClient.invalidateQueries({
				queryKey: planMarksQueryKey(activeHostUrl, projectId),
			});
		},
		[activeHostUrl, projectId, queryClient],
	);
	return useMemo(
		() => ({
			marked,
			set: (plan: string) => change(plan, "set"),
			clear: (plan: string) => change(plan, "clear"),
		}),
		[marked, change],
	);
}
