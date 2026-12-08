import { useEffect, useMemo, useState } from "react";
import {
	type DashboardSidebarPort,
	useDashboardSidebarPortsData,
} from "renderer/routes/_authenticated/_dashboard/components/DashboardSidebar/hooks/useDashboardSidebarPortsData";
import { useAccessibleWorkspaces } from "renderer/routes/_authenticated/_dashboard/workspaces/hooks/useAccessibleWorkspaces";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import {
	deriveSessionRows,
	type SessionRow,
} from "../../utils/deriveSessionRows";
import { type SessionStatusState, useSessionStatus } from "../useSessionStatus";

const CLOCK_TICK_MS = 30_000;

/** The sessions of the project that the given workspace belongs to. */
export function useSessionsOverview(currentWorkspaceId: string): {
	projectName: string | null;
	rows: SessionRow[];
	statusState: SessionStatusState;
	now: number;
} {
	const { activeHostUrl } = useLocalHostService();
	const { all } = useAccessibleWorkspaces({ liveState: "status" });
	const { workspacePortGroups } = useDashboardSidebarPortsData();
	const [now, setNow] = useState(() => Date.now());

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
				{ projectId, workspaces: all, statuses, portsByWorkspaceId },
				now,
			),
		[projectId, all, statuses, portsByWorkspaceId, now],
	);
	return {
		projectName: current?.projectName ?? null,
		rows,
		statusState,
		now,
	};
}
