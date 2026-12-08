import { useNavigate, useRouter } from "@tanstack/react-router";
import { useMemo } from "react";
import { reportRendererError } from "renderer/lib/report-renderer-error";
import {
	navigateToWorkspace,
	navigateToWorkspaceAndThen,
} from "renderer/routes/_authenticated/_dashboard/utils/workspace-navigation";
import { useCollections } from "renderer/routes/_authenticated/providers/CollectionsProvider";
import { runPaneLayoutOp } from "renderer/routes/_authenticated/utils/runPaneLayoutOp";

export interface SessionActions {
	openWorkspace: (workspaceId: string) => void;
	openTerminal: (workspaceId: string, terminalId: string | null) => void;
	openChanges: (workspaceId: string) => void;
}

export function useSessionActions(): SessionActions {
	const navigate = useNavigate();
	const router = useRouter();
	const collections = useCollections();
	return useMemo(
		() => ({
			openWorkspace: (workspaceId) => {
				void navigateToWorkspace(workspaceId, navigate).catch(
					reportRendererError,
				);
			},
			openTerminal: (workspaceId, terminalId) => {
				void navigateToWorkspace(workspaceId, navigate, {
					search: terminalId
						? { terminalId, focusRequestId: crypto.randomUUID() }
						: {},
				}).catch(reportRendererError);
			},
			openChanges: (workspaceId) => {
				void navigateToWorkspaceAndThen(workspaceId, router, () => {
					runPaneLayoutOp(collections, workspaceId, {
						type: "open",
						tool: "changes",
					});
				}).catch(reportRendererError);
			},
		}),
		[navigate, router, collections],
	);
}
