import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { getHostEventBus } from "renderer/lib/host-event-bus";

export interface LiveUpdates {
	/** The host tells the app about changes as they happen. */
	connected: boolean;
	/** When the host last reported a change, or null before the first one. */
	lastChangeAt: number | null;
}

/** Refetches sessions and plans as soon as the host reports a change to their files. */
export function useLiveUpdates(
	hostUrl: string | null,
	projectId: string | null,
): LiveUpdates {
	const queryClient = useQueryClient();
	const [connected, setConnected] = useState(false);
	const [lastChangeAt, setLastChangeAt] = useState<number | null>(null);

	useEffect(() => {
		if (!hostUrl || !projectId) return;
		const bus = getHostEventBus(hostUrl);
		const releaseBus = bus.retain();
		let open = bus.getConnectionStatus().state === "open";
		setConnected(open);
		const refetchAll = () => {
			void queryClient.invalidateQueries({
				queryKey: ["session-status", hostUrl],
			});
			void queryClient.invalidateQueries({
				queryKey: ["for-you-plans", hostUrl, projectId],
			});
			void queryClient.invalidateQueries({
				queryKey: ["planner-board", hostUrl],
			});
		};
		const stopStatus = bus.subscribeConnectionStatus((status) => {
			const nowOpen = status.state === "open";
			// Changes during the gap were never sent: read everything once again.
			if (nowOpen && !open) refetchAll();
			open = nowOpen;
			setConnected(nowOpen);
		});
		const stopSessions = bus.on("session-status:changed", projectId, () => {
			setLastChangeAt(Date.now());
			void queryClient.invalidateQueries({
				queryKey: ["session-status", hostUrl],
			});
		});
		const stopPlans = bus.on("plan-progress:changed", projectId, () => {
			setLastChangeAt(Date.now());
			void queryClient.invalidateQueries({
				queryKey: ["for-you-plans", hostUrl, projectId],
			});
			void queryClient.invalidateQueries({
				queryKey: ["voorman-board", hostUrl, projectId],
			});
		});
		const stopPlanner = bus.on("planner:changed", "*", () => {
			setLastChangeAt(Date.now());
			void queryClient.invalidateQueries({
				queryKey: ["planner-board", hostUrl],
			});
		});
		return () => {
			stopPlanner();
			stopSessions();
			stopPlans();
			stopStatus();
			releaseBus();
		};
	}, [hostUrl, projectId, queryClient]);

	return { connected, lastChangeAt };
}
