import { useEffect, useMemo, useState } from "react";
import {
	type DashboardSidebarPort,
	useDashboardSidebarPortsData,
} from "renderer/routes/_authenticated/_dashboard/components/DashboardSidebar/hooks/useDashboardSidebarPortsData";
import {
	isParked,
	type SessionQuestionSet,
	type useSessionQuestions,
} from "renderer/routes/_authenticated/_dashboard/hooks/useSessionQuestions";
import { useQuestionAnswersStore } from "renderer/routes/_authenticated/_dashboard/stores/questionAnswersStore";
import { useAccessibleWorkspaces } from "renderer/routes/_authenticated/_dashboard/workspaces/hooks/useAccessibleWorkspaces";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import {
	deriveSessionRows,
	type SessionRow,
} from "../../utils/deriveSessionRows";
import { useLiveAgents } from "../useLiveAgents";
import { type SessionStatusState, useSessionStatus } from "../useSessionStatus";

const CLOCK_TICK_MS = 30_000;

function countQuestions(sets: SessionQuestionSet[]): Map<string, number> {
	const counts = new Map<string, number>();
	for (const set of sets) {
		if (isParked(set)) continue;
		counts.set(
			set.workspaceId,
			(counts.get(set.workspaceId) ?? 0) + set.questions.length,
		);
	}
	return counts;
}

/** The sessions of the project that the given workspace belongs to. */
export function useSessionsOverview(
	currentWorkspaceId: string,
	questions: ReturnType<typeof useSessionQuestions>,
): {
	projectName: string | null;
	rows: SessionRow[];
	statusState: SessionStatusState;
	now: number;
	questions: ReturnType<typeof useSessionQuestions>;
} {
	const { activeHostUrl } = useLocalHostService();
	const { all } = useAccessibleWorkspaces({ liveState: "status" });
	const { workspacePortGroups } = useDashboardSidebarPortsData();
	const [now, setNow] = useState(() => Date.now());
	const agents = useLiveAgents();
	const queued = useQuestionAnswersStore((state) => state.bySetId);
	const questionCounts = useMemo(
		() => countQuestions(questions.sets),
		[questions.sets],
	);
	const continuing = useMemo(
		() =>
			new Set(
				Object.values(queued)
					.filter(
						(entry) =>
							entry.status !== "session-gone" && entry.status !== "failed",
					)
					.map((entry) => entry.workspaceId),
			),
		[queued],
	);

	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), CLOCK_TICK_MS);
		return () => clearInterval(timer);
	}, []);

	const current = all.find((workspace) => workspace.id === currentWorkspaceId);
	const projectId = current?.projectId ?? null;
	const projectWorkspaceIds = useMemo(
		() =>
			projectId === null
				? []
				: all
						.filter(
							(workspace) =>
								workspace.projectId === projectId &&
								workspace.hostType === "local-device",
						)
						.map((workspace) => workspace.id),
		[all, projectId],
	);
	const { statuses, state: statusState } = useSessionStatus(
		activeHostUrl,
		projectWorkspaceIds,
	);
	const portsByWorkspaceId = useMemo(
		() =>
			new Map<string, DashboardSidebarPort[]>(
				workspacePortGroups.map((group) => [group.workspaceId, group.ports]),
			),
		[workspacePortGroups],
	);

	const rows = useMemo(
		() =>
			deriveSessionRows(
				{
					projectId,
					workspaces: all,
					statuses,
					portsByWorkspaceId,
					questionCounts,
					continuing,
					agents: agents ?? undefined,
				},
				now,
			),
		[
			projectId,
			all,
			statuses,
			portsByWorkspaceId,
			questionCounts,
			continuing,
			agents,
			now,
		],
	);
	return {
		projectName: current?.projectName ?? null,
		rows,
		statusState,
		now,
		questions,
	};
}
