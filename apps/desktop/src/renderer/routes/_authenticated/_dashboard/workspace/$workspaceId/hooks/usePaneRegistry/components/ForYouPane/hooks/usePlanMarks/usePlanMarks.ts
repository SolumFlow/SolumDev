import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo } from "react";
import { getHostEventBus } from "renderer/lib/host-event-bus";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import { keepWithinProject } from "../../utils/keepWithinProject";

const FALLBACK_REFETCH_MS = 60_000;

function planMarksQueryKey(hostUrl: string | null, projectId: string | null) {
	return ["plan-marks", hostUrl, projectId] as const;
}

export type PlanMarkKind = "done" | "queued";

export interface PlanMarks {
	/** Plans the user marked as done, by folder. */
	marked: ReadonlySet<string>;
	/** Plans the user put in the voorman's queue, by folder. */
	queued: ReadonlySet<string>;
	set: (plan: string, mark?: PlanMarkKind) => Promise<void>;
	clear: (plan: string) => Promise<void>;
}

/** The marks the user set on plans in the app: done, or in the voorman's queue. */
export function usePlanMarks(projectId: string | null): PlanMarks {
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
		placeholderData: keepWithinProject(projectId),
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

	const { marked, queued } = useMemo(() => {
		const marks = data?.marks ?? [];
		const of = (kind: PlanMarkKind) =>
			new Set(
				marks.filter((mark) => mark.mark === kind).map((mark) => mark.plan),
			);
		return { marked: of("done"), queued: of("queued") };
	}, [data]);
	const change = useCallback(
		async (plan: string, how: PlanMarkKind | "clear") => {
			if (!activeHostUrl || !projectId) return;
			const marks = getHostServiceClientByUrl(activeHostUrl).planMarks;
			if (how === "clear") await marks.clear.mutate({ projectId, plan });
			else await marks.set.mutate({ projectId, plan, mark: how });
			await queryClient.invalidateQueries({
				queryKey: planMarksQueryKey(activeHostUrl, projectId),
			});
		},
		[activeHostUrl, projectId, queryClient],
	);
	return useMemo(
		() => ({
			marked,
			queued,
			set: (plan: string, mark: PlanMarkKind = "done") => change(plan, mark),
			clear: (plan: string) => change(plan, "clear"),
		}),
		[marked, queued, change],
	);
}
