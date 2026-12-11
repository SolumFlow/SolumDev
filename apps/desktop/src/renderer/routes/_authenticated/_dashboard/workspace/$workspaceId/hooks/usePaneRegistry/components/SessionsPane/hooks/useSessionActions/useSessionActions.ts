import { useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { toast } from "@superset/ui/sonner";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { useMemo } from "react";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { reportRendererError } from "renderer/lib/report-renderer-error";
import {
	navigateToWorkspace,
	navigateToWorkspaceAndThen,
} from "renderer/routes/_authenticated/_dashboard/utils/workspace-navigation";
import { useCollections } from "renderer/routes/_authenticated/providers/CollectionsProvider";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import { runPaneLayoutOp } from "renderer/routes/_authenticated/utils/runPaneLayoutOp";
import { useDeleteWorkspaceIntent } from "renderer/stores/delete-workspace-intent";

const VOORMAN_AGENT = "claude";
const VOORMAN_RESUME_PROMPT = "/voorman hervat";

export interface SessionMessageTarget {
	workspaceId: string;
	name: string;
	terminalId: string;
}

export interface SessionActions {
	openWorkspace: (workspaceId: string) => void;
	openTerminal: (workspaceId: string, terminalId: string | null) => void;
	openChanges: (workspaceId: string) => void;
	/** Opens the For you tab on a plan, by folder or title. */
	openPlan: (workspaceId: string, plan: string) => void;
	/** Types the text into the agent; resolves true when it was sent. */
	sendMessage: (target: SessionMessageTarget, text: string) => Promise<boolean>;
	startVoorman: (workspaceId: string) => Promise<void>;
	cleanUp: (workspace: { workspaceId: string; name: string }) => void;
}

export function useSessionActions(): SessionActions {
	const { t } = useLingui();
	const navigate = useNavigate();
	const router = useRouter();
	const collections = useCollections();
	const { activeHostUrl } = useLocalHostService();
	return useMemo(() => {
		const client = () => {
			if (!activeHostUrl) {
				throw new Error(t({ message: "The host service does not answer" }));
			}
			return getHostServiceClientByUrl(activeHostUrl);
		};
		return {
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
			openPlan: (workspaceId, plan) => {
				void navigateToWorkspace(workspaceId, navigate, {
					search: {
						openForYouRequestId: crypto.randomUUID(),
						forYouPlan: plan,
					},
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
			sendMessage: async (target, text) => {
				try {
					const result = await client().sessionStatus.sendMessage.mutate({
						workspaceId: target.workspaceId,
						terminalId: target.terminalId,
						text,
					});
					if (result.status === "session-gone") {
						toast.error(
							t({ message: `${target.name} has no running agent any more` }),
						);
						return false;
					}
					toast.success(t({ message: `Sent to ${target.name}` }));
					return true;
				} catch (error) {
					toast.error(errorMessage(error));
					return false;
				}
			},
			startVoorman: async (workspaceId) => {
				try {
					await client().agents.run.mutate({
						workspaceId,
						agent: VOORMAN_AGENT,
						prompt: VOORMAN_RESUME_PROMPT,
					});
					toast.success(t({ message: "The voorman is starting" }));
				} catch (error) {
					toast.error(errorMessage(error));
				}
			},
			cleanUp: ({ workspaceId, name }) => {
				useDeleteWorkspaceIntent
					.getState()
					.request({ workspaceId, workspaceName: name });
			},
		};
	}, [t, navigate, router, collections, activeHostUrl]);
}
