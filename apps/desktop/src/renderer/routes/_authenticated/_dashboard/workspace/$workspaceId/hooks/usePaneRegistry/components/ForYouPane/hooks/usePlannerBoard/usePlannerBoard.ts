import type { AppRouter } from "@superset/host-service";
import { errorMessage } from "@superset/i18n/errors";
import { toast } from "@superset/ui/sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { inferRouterInputs, inferRouterOutputs } from "@trpc/server";
import { useCallback } from "react";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";

type Outputs = inferRouterOutputs<AppRouter>["planner"];
type Inputs = inferRouterInputs<AppRouter>["planner"];
export type PlannerBoardData = Outputs["board"];
export type PlannerCommandInput = Inputs["command"]["command"];
export type PlannerPhase = PlannerBoardData["phases"][number];
export type PlannerReason = PlannerPhase["reason"];

const REFRESH_MS = 60_000;

export function plannerBoardKey(hostUrl: string | null | undefined) {
	return ["planner-board", hostUrl] as const;
}

export type PlannerBoardState =
	| { kind: "loading" }
	| { kind: "error"; message: string }
	| { kind: "unsupported" }
	| { kind: "ready"; data: PlannerBoardData };

export interface PlannerBoardControls {
	/** Resolves false when the choice did not get through. */
	command: (command: PlannerCommandInput) => Promise<boolean>;
	emergencyStop: (on: boolean) => Promise<boolean>;
	markRead: (id: string) => Promise<boolean>;
	retry: () => void;
}

const UNSUPPORTED = Symbol("unsupported");

/** The host's planner board; a host from before the planner says so instead of failing. */
export function usePlannerBoard(): {
	state: PlannerBoardState;
	controls: PlannerBoardControls;
} {
	const { activeHostUrl } = useLocalHostService();
	const queryClient = useQueryClient();
	const key = plannerBoardKey(activeHostUrl);
	const board = useQuery({
		queryKey: key,
		enabled: !!activeHostUrl,
		queryFn: async () => {
			if (!activeHostUrl) return null;
			try {
				return await getHostServiceClientByUrl(
					activeHostUrl,
				).planner.board.query();
			} catch (error) {
				if (/No procedure found|NOT_FOUND|404/.test(String(error)))
					return UNSUPPORTED;
				throw error;
			}
		},
		refetchInterval: REFRESH_MS,
		refetchIntervalInBackground: false,
	});

	const refresh = useCallback(
		() =>
			queryClient.invalidateQueries({
				queryKey: plannerBoardKey(activeHostUrl),
			}),
		[activeHostUrl, queryClient],
	);

	const run = useCallback(
		async (
			send: () => Promise<{ accepted: boolean } | { marked: boolean }>,
		) => {
			try {
				const answer = await send();
				await refresh();
				return "accepted" in answer ? answer.accepted : answer.marked;
			} catch (error) {
				toast.error(errorMessage(error));
				return false;
			}
		},
		[refresh],
	);

	const client = activeHostUrl
		? getHostServiceClientByUrl(activeHostUrl)
		: null;
	const controls: PlannerBoardControls = {
		command: (command) =>
			client
				? run(() =>
						client.planner.command.mutate({
							dedupeKey: crypto.randomUUID(),
							command,
						}),
					)
				: Promise.resolve(false),
		emergencyStop: (on) =>
			client
				? run(() =>
						client.planner.emergencyStop.mutate({
							dedupeKey: crypto.randomUUID(),
							on,
							confirmed: true,
						}),
					)
				: Promise.resolve(false),
		markRead: (id) =>
			client
				? run(() => client.planner.markRead.mutate({ id }))
				: Promise.resolve(false),
		retry: () => void board.refetch(),
	};

	const data = board.data;
	const state: PlannerBoardState =
		data === UNSUPPORTED
			? { kind: "unsupported" }
			: data
				? { kind: "ready", data }
				: board.isError
					? { kind: "error", message: errorMessage(board.error) }
					: { kind: "loading" };
	return { state, controls };
}
