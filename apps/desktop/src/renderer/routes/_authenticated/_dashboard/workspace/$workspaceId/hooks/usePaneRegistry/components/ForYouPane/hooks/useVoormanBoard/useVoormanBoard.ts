import type { AppRouter } from "@superset/host-service";
import { errorMessage } from "@superset/i18n/errors";
import { toast } from "@superset/ui/sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { inferRouterInputs, inferRouterOutputs } from "@trpc/server";
import { useCallback } from "react";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import { keepWithinProject } from "../../utils/keepWithinProject";

type Outputs = inferRouterOutputs<AppRouter>["voormanBoard"];
type Inputs = inferRouterInputs<AppRouter>["voormanBoard"];
export type VoormanBoardData = Outputs["read"];
export type VoormanRequestKind = Inputs["request"]["kind"];
export type VoormanRequestTarget = Inputs["request"]["target"];

const REFRESH_MS = 60_000;

export function voormanBoardKey(
	hostUrl: string | null | undefined,
	projectId: string | null,
) {
	return ["voorman-board", hostUrl, projectId] as const;
}

export interface VoormanBoard {
	/** Null while loading, or when the host predates the board. */
	data: VoormanBoardData | null;
	/** Asks the voorman; resolves false when the request did not get through. */
	request: (
		kind: VoormanRequestKind,
		target: VoormanRequestTarget,
		more?: VoormanRequestTarget[],
	) => Promise<boolean>;
}

/** The voorman's last round for the project, and what the app asked him. */
export function useVoormanBoard(projectId: string | null): VoormanBoard {
	const { activeHostUrl } = useLocalHostService();
	const queryClient = useQueryClient();
	const key = voormanBoardKey(activeHostUrl, projectId);
	const board = useQuery({
		queryKey: key,
		enabled: !!activeHostUrl && !!projectId,
		queryFn: async () => {
			if (!activeHostUrl || !projectId) return null;
			try {
				return await getHostServiceClientByUrl(
					activeHostUrl,
				).voormanBoard.read.query({ projectId });
			} catch (error) {
				if (/No procedure found/.test(String(error))) return null;
				throw error;
			}
		},
		refetchInterval: REFRESH_MS,
		refetchIntervalInBackground: false,
		placeholderData: keepWithinProject(projectId),
	});

	const request = useCallback(
		async (
			kind: VoormanRequestKind,
			target: VoormanRequestTarget,
			more?: VoormanRequestTarget[],
		) => {
			if (!activeHostUrl || !projectId) return false;
			try {
				await getHostServiceClientByUrl(
					activeHostUrl,
				).voormanBoard.request.mutate({
					where: { projectId },
					id: crypto.randomUUID(),
					kind,
					target,
					...(more?.length ? { more } : {}),
				});
				await queryClient.invalidateQueries({
					queryKey: voormanBoardKey(activeHostUrl, projectId),
				});
				return true;
			} catch (error) {
				toast.error(errorMessage(error));
				return false;
			}
		},
		[activeHostUrl, projectId, queryClient],
	);

	return { data: board.data ?? null, request };
}
