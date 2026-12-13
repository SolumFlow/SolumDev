import type { AppRouter } from "@superset/host-service";
import { useQuery } from "@tanstack/react-query";
import type { inferRouterOutputs } from "@trpc/server";
import { useEffect, useMemo, useState } from "react";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import {
	type ForYouAction,
	useForYouActions,
} from "renderer/routes/_authenticated/_dashboard/hooks/useForYouActions";
import type {
	SessionQuestionSet,
	useSessionQuestions,
} from "renderer/routes/_authenticated/_dashboard/hooks/useSessionQuestions";
import { useAccessibleWorkspaces } from "renderer/routes/_authenticated/_dashboard/workspaces/hooks/useAccessibleWorkspaces";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import {
	buildForYouModel,
	type ForYouModel,
} from "../../utils/buildForYouModel";
import type { RunWorkspaceCandidate } from "../../utils/chooseRunWorkspace";
import { keepWithinProject } from "../../utils/keepWithinProject";
import { agedCheckEvidence, checkEvidenceOf } from "../../utils/phaseStatus";
import { type CheckQueueReading, checkQueueReadKey } from "../useCheckQueue";

type RouterOutputs = inferRouterOutputs<AppRouter>;
export type PlanProgressResult = RouterOutputs["planProgress"]["list"];

const PLAN_REFETCH_MS = 60_000;
const CLOCK_TICK_MS = 60_000;

export type ForYouData = {
	projectId: string | null;
	projectName: string | null;
	model: ForYouModel<ForYouAction, SessionQuestionSet>;
	asOf: PlanProgressResult["asOf"];
	plansState: "loading" | "ready" | "unavailable";
	workspaceNames: ReadonlyMap<string, string>;
	workspaces: RunWorkspaceCandidate[];
	now: number;
	questions: ReturnType<typeof useSessionQuestions>;
	actions: ReturnType<typeof useForYouActions>;
};

/** Plans, actions and questions of the project the given workspace belongs to. */
export function useForYouData(
	currentWorkspaceId: string,
	questions: ReturnType<typeof useSessionQuestions>,
	/** Workspaces whose agent works now. */
	workingWorkspaceIds: ReadonlySet<string>,
): ForYouData {
	const { activeHostUrl } = useLocalHostService();
	const { all } = useAccessibleWorkspaces({ liveState: "cached" });
	const current = all.find((workspace) => workspace.id === currentWorkspaceId);
	const projectId = current?.projectId ?? null;
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), CLOCK_TICK_MS);
		return () => clearInterval(timer);
	}, []);

	// Only observes the read the check queue hook makes; it never reads by itself.
	const checkReading = useQuery<CheckQueueReading>({
		queryKey: checkQueueReadKey(activeHostUrl, projectId),
		enabled: false,
		queryFn: () => {
			if (!activeHostUrl || !projectId) {
				throw new Error("No project to read the check queue for");
			}
			return getHostServiceClientByUrl(activeHostUrl).checkQueue.read.query({
				projectId,
			});
		},
	});
	const checks = useMemo(
		() =>
			agedCheckEvidence(
				checkEvidenceOf(checkReading.data?.snapshot),
				checkReading.dataUpdatedAt,
				now,
			),
		[checkReading.data, checkReading.dataUpdatedAt, now],
	);

	const plansQuery = useQuery({
		queryKey: ["for-you-plans", activeHostUrl, projectId],
		enabled: !!activeHostUrl && !!projectId,
		queryFn: async (): Promise<PlanProgressResult> => {
			if (!activeHostUrl || !projectId) return { asOf: null, plans: [] };
			return getHostServiceClientByUrl(activeHostUrl).planProgress.list.query({
				projectId,
			});
		},
		refetchInterval: PLAN_REFETCH_MS,
		refetchOnMount: "always",
		placeholderData: keepWithinProject(projectId),
	});
	const actions = useForYouActions();

	const projectWorkspaceIds = useMemo(
		() =>
			new Set(
				all
					.filter((workspace) => projectId && workspace.projectId === projectId)
					.map((workspace) => workspace.id),
			),
		[all, projectId],
	);
	const workspaceNames = useMemo(
		() => new Map(all.map((workspace) => [workspace.id, workspace.name])),
		[all],
	);
	const model = useMemo(
		() =>
			buildForYouModel(
				plansQuery.data?.plans ?? [],
				actions.actions.filter(
					(action) =>
						action.projectId === projectId ||
						(action.projectId === null &&
							projectWorkspaceIds.has(action.workspaceId)),
				),
				questions.sets.filter((set) =>
					projectWorkspaceIds.has(set.workspaceId),
				),
				checks,
				workingWorkspaceIds,
			),
		[
			plansQuery.data,
			actions.actions,
			questions.sets,
			projectId,
			projectWorkspaceIds,
			checks,
			workingWorkspaceIds,
		],
	);

	return {
		projectId,
		projectName: current?.projectName ?? null,
		model,
		asOf: plansQuery.data?.asOf ?? null,
		plansState: plansQuery.isError
			? "unavailable"
			: plansQuery.data
				? "ready"
				: "loading",
		workspaceNames,
		workspaces: all,
		now,
		questions,
		actions,
	};
}
