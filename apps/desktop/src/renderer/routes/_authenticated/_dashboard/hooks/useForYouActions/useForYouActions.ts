import type { AppRouter } from "@superset/host-service";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { inferRouterOutputs } from "@trpc/server";
import { useCallback, useEffect, useMemo } from "react";
import { getHostEventBus } from "renderer/lib/host-event-bus";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";

type RouterOutputs = inferRouterOutputs<AppRouter>;
export type ForYouAction =
	RouterOutputs["sessionActions"]["list"]["actions"][number];

const FOR_YOU_ACTIONS_QUERY_KEY = "for-you-actions";
const FALLBACK_REFETCH_MS = 30_000;

export function forYouActionsQueryKey(hostUrl: string | null) {
	return [FOR_YOU_ACTIONS_QUERY_KEY, hostUrl] as const;
}

export function isActionReady(action: ForYouAction): boolean {
	return action.status === "open" && action.ready;
}

const NO_ACTIONS: ForYouAction[] = [];

/** Actions of every project on this host, open and recently closed. */
export function useForYouActionList({
	poll = true,
}: {
	/** False for a reader that lives beside one that polls. */
	poll?: boolean;
} = {}) {
	const { activeHostUrl } = useLocalHostService();
	const { data, isError } = useQuery({
		queryKey: forYouActionsQueryKey(activeHostUrl),
		enabled: !!activeHostUrl,
		queryFn: async () => {
			if (!activeHostUrl) return { actions: [] as ForYouAction[] };
			try {
				return await getHostServiceClientByUrl(
					activeHostUrl,
				).sessionActions.list.query({ includeClosed: true });
			} catch (error) {
				// A host from before actions knows no such router: show none.
				if (/No procedure found/.test(String(error))) return { actions: [] };
				throw error;
			}
		},
		refetchInterval: poll ? FALLBACK_REFETCH_MS : false,
		staleTime: poll ? 0 : FALLBACK_REFETCH_MS,
		placeholderData: (previous) => previous,
	});
	return {
		actions: data?.actions ?? NO_ACTIONS,
		unavailable: isError,
		/** The list was read once, or could not be read. */
		loaded: data !== undefined || isError,
	};
}

/** The actions with their mutations. New ones arrive through the `actions:changed` event; the interval is a fallback. */
export function useForYouActions() {
	const { activeHostUrl } = useLocalHostService();
	const queryClient = useQueryClient();
	const { actions, unavailable, loaded } = useForYouActionList();

	useEffect(() => {
		if (!activeHostUrl) return;
		const bus = getHostEventBus(activeHostUrl);
		const removeListener = bus.on("actions:changed", "*", () => {
			void queryClient.invalidateQueries({
				queryKey: forYouActionsQueryKey(activeHostUrl),
			});
		});
		const releaseBus = bus.retain();
		return () => {
			removeListener();
			releaseBus();
		};
	}, [activeHostUrl, queryClient]);

	const refresh = useCallback(
		() =>
			queryClient.invalidateQueries({
				queryKey: forYouActionsQueryKey(activeHostUrl),
			}),
		[activeHostUrl, queryClient],
	);
	const client = useMemo(
		() =>
			activeHostUrl
				? getHostServiceClientByUrl(activeHostUrl).sessionActions
				: null,
		[activeHostUrl],
	);

	return {
		actions,
		unavailable,
		loaded,
		client,
		refresh,
	};
}
