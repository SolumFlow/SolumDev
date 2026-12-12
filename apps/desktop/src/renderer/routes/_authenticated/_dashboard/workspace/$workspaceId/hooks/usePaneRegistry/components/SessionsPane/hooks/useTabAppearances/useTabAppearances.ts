import type { WorkspaceState } from "@superset/panes";
import { resolveTabAppearance } from "@superset/panes";
import { useLiveQuery } from "@tanstack/react-db";
import { useCallback, useMemo } from "react";
import { useCollections } from "renderer/routes/_authenticated/providers/CollectionsProvider";
import type { TabLook } from "../../components/SessionTabChip";

type Layout = WorkspaceState<unknown> | null | undefined;

/** The look of the tab that holds a terminal, read from each workspace's saved layout. */
export function useTabAppearances(): (
	workspaceId: string,
	terminalId: string | null,
) => TabLook | null {
	const collections = useCollections();
	const { data: rows = [] } = useLiveQuery(
		(q) =>
			q
				.from({ workspaceLocalState: collections.workspaceLocalState })
				.select(({ workspaceLocalState }) => ({
					workspaceId: workspaceLocalState.workspaceId,
					paneLayout: workspaceLocalState.paneLayout,
					rightPaneLayout: workspaceLocalState.rightPaneLayout,
				})),
		[collections],
	);
	const byWorkspace = useMemo(
		() =>
			new Map(
				rows.map((row) => [
					row.workspaceId,
					[row.paneLayout as Layout, row.rightPaneLayout as Layout],
				]),
			),
		[rows],
	);
	return useCallback(
		(workspaceId, terminalId) => {
			const layouts = byWorkspace.get(workspaceId);
			if (!layouts || !terminalId) return null;
			for (const layout of layouts) {
				for (const tab of layout?.tabs ?? []) {
					const holds = Object.values(tab.panes).some(
						(pane) =>
							pane.kind === "terminal" &&
							(pane.data as { terminalId?: string } | undefined)?.terminalId ===
								terminalId,
					);
					if (holds) return { ...resolveTabAppearance(tab), closed: false };
				}
			}
			return { closed: true };
		},
		[byWorkspace],
	);
}
