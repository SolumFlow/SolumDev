import type { AppRouter } from "@superset/host-service";
import { errorMessage } from "@superset/i18n/errors";
import { toast } from "@superset/ui/sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { inferRouterInputs, inferRouterOutputs } from "@trpc/server";
import { useCallback, useMemo, useRef } from "react";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import { awaitsOwnRound } from "../../utils/plannerLists";

type Outputs = inferRouterOutputs<AppRouter>["planner"];
type Inputs = inferRouterInputs<AppRouter>["planner"];
export type PlannerBoardData = Outputs["board"];
export type PlannerCommandInput = Inputs["command"]["command"];
export type PlannerPhase = PlannerBoardData["phases"][number];
export type PlannerReason = PlannerPhase["reason"];

const REFRESH_MS = 60_000;
const FIRST_ROUND_REFRESH_MS = 2_000;
const FIRST_ROUND_WAIT_MS = 90_000;

export function plannerBoardKey(hostUrl: string | null | undefined) {
	return ["planner-board", hostUrl] as const;
}

export type PlannerBoardState =
	| { kind: "loading" }
	| { kind: "error"; message: string }
	| { kind: "unsupported" }
	| {
			kind: "ready";
			data: PlannerBoardData;
			/** The last read failed; the data is the board as it was before. */
			unreachable?: boolean;
	  };

export type SwitchablePlannerMode = Inputs["setMode"]["mode"];

/** Why the mode stayed as it was; `unsupported` is a host from before the switch. */
export type PlannerModeAnswer =
	| "changed"
	| "unchanged"
	| "pinned-by-environment"
	| "simulation"
	| "config-unreadable"
	| "no-planner"
	| "unsupported"
	| "failed";

export interface PlannerBoardControls {
	/** Resolves false when the choice did not get through. */
	command: (command: PlannerCommandInput) => Promise<boolean>;
	emergencyStop: (on: boolean) => Promise<boolean>;
	markRead: (id: string) => Promise<boolean>;
	setMode: (mode: SwitchablePlannerMode) => Promise<PlannerModeAnswer>;
	/** Off and on again: a planner that went silent starts a new coordinator. */
	restart: () => Promise<PlannerModeAnswer>;
	retry: () => void;
}

const UNSUPPORTED = Symbol("unsupported");

const routeMissing = (error: unknown) =>
	/No procedure found/.test(String(error));

/** The host's planner board; a host from before the planner says so instead of failing. */
export function usePlannerBoard(): {
	state: PlannerBoardState;
	controls: PlannerBoardControls;
} {
	const { activeHostUrl } = useLocalHostService();
	const queryClient = useQueryClient();
	const key = plannerBoardKey(activeHostUrl);
	const waitsSince = useRef<number | null>(null);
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
				if (routeMissing(error)) return UNSUPPORTED;
				throw error;
			}
		},
		refetchInterval: ({ state }) => {
			const waits =
				!!state.data &&
				state.data !== UNSUPPORTED &&
				awaitsOwnRound(state.data);
			if (!waits) {
				waitsSince.current = null;
				return REFRESH_MS;
			}
			waitsSince.current ??= Date.now();
			return Date.now() - waitsSince.current < FIRST_ROUND_WAIT_MS
				? FIRST_ROUND_REFRESH_MS
				: REFRESH_MS;
		},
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
	const setMode = async (
		mode: SwitchablePlannerMode,
	): Promise<PlannerModeAnswer> => {
		if (!client) return "failed";
		try {
			const answer = await client.planner.setMode.mutate({ mode });
			await refresh();
			if ("refused" in answer) return answer.refused;
			return answer.changed ? "changed" : "unchanged";
		} catch (error) {
			return routeMissing(error) ? "unsupported" : "failed";
		}
	};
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
		setMode,
		restart: async () => {
			const stopped = await setMode("off");
			return stopped === "changed" || stopped === "unchanged"
				? setMode("read-only")
				: stopped;
		},
		retry: () => void board.refetch(),
	};

	const { data, isError, error } = board;
	const state = useMemo<PlannerBoardState>(
		() =>
			data === UNSUPPORTED
				? { kind: "unsupported" }
				: data
					? { kind: "ready", data, unreachable: isError }
					: isError
						? { kind: "error", message: errorMessage(error) }
						: { kind: "loading" },
		[data, isError, error],
	);
	return { state, controls };
}
