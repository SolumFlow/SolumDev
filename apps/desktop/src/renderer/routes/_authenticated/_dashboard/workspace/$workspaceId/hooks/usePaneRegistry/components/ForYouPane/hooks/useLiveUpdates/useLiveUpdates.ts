import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { getHostEventBus } from "renderer/lib/host-event-bus";

/** A connection that drops and comes back within this time is not shown as lost. */
const SILENCE_GRACE_MS = 5_000;

export interface LiveUpdates {
	/** The host tells the app about changes as they happen. */
	connected: boolean;
	/** When the host last reported a change, or null before the first one. */
	lastChangeAt: number | null;
	/** Since when the host does not answer; null while it answers or a short gap is not over. */
	silentSince: number | null;
	/** Dials the host now and reads everything again. */
	reconnect: () => void;
}

/** Refetches sessions and plans as soon as the host reports a change to their files. */
export function useLiveUpdates(
	hostUrl: string | null,
	projectId: string | null,
): LiveUpdates {
	const queryClient = useQueryClient();
	const [connected, setConnected] = useState(false);
	const [lastChangeAt, setLastChangeAt] = useState<number | null>(null);
	const [silentSince, setSilentSince] = useState<number | null>(null);

	const refetchAll = useCallback(() => {
		if (!hostUrl || !projectId) return;
		for (const queryKey of [
			["session-status", hostUrl],
			["for-you-plans", hostUrl, projectId],
			["voorman-board", hostUrl, projectId],
			["planner-board", hostUrl],
		]) {
			void queryClient.invalidateQueries({ queryKey });
		}
	}, [hostUrl, projectId, queryClient]);

	useEffect(() => {
		if (!hostUrl || !projectId) return;
		const bus = getHostEventBus(hostUrl);
		const releaseBus = bus.retain();
		let open = bus.getConnectionStatus().state === "open";
		let grace: ReturnType<typeof setTimeout> | null = null;
		const noteSilence = (since: number) => {
			grace ??= setTimeout(() => setSilentSince(since), SILENCE_GRACE_MS);
		};
		const noteAnswer = () => {
			if (grace) clearTimeout(grace);
			grace = null;
			setSilentSince(null);
		};
		setConnected(open);
		if (open) noteAnswer();
		else noteSilence(bus.getConnectionStatus().since);
		const stopStatus = bus.subscribeConnectionStatus((status) => {
			const nowOpen = status.state === "open";
			// Changes during the gap were never sent: read everything once again.
			if (nowOpen && !open) refetchAll();
			if (nowOpen) noteAnswer();
			else if (open) noteSilence(Date.now());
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
			if (grace) clearTimeout(grace);
			stopPlanner();
			stopSessions();
			stopPlans();
			stopStatus();
			releaseBus();
		};
	}, [hostUrl, projectId, queryClient, refetchAll]);

	const reconnect = useCallback(() => {
		if (!hostUrl) return;
		getHostEventBus(hostUrl).reconnect();
		refetchAll();
	}, [hostUrl, refetchAll]);

	return { connected, lastChangeAt, silentSince, reconnect };
}
