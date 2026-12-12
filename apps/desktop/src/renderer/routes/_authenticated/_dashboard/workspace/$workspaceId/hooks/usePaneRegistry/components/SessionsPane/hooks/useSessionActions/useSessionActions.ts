import { useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { isMissingProcedureError } from "@superset/shared/missing-procedure-error";
import { toast } from "@superset/ui/sonner";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { TRPCClientError } from "@trpc/client";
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
	/**
	 * The agent start the message is for. With it, the host delivers only
	 * while that same agent runs in the terminal.
	 */
	agent?: { agentId: string; launchId?: string; startedAt: number };
}

export interface SendMessageOptions {
	/** The same id for a retry of the same message, so it goes out once. */
	requestId?: string;
}

export interface SessionActions {
	openWorkspace: (workspaceId: string) => void;
	openTerminal: (workspaceId: string, terminalId: string | null) => void;
	openChanges: (workspaceId: string) => void;
	/** Opens the For you tab on a plan, by folder or title. */
	openPlan: (workspaceId: string, plan: string) => void;
	/** Types the text into the agent; resolves true when it was sent. */
	sendMessage: (
		target: SessionMessageTarget,
		text: string,
		options?: SendMessageOptions,
	) => Promise<boolean>;
	startVoorman: (workspaceId: string) => Promise<void>;
	cleanUp: (workspace: { workspaceId: string; name: string }) => void;
}

/** No answer came back: the message may or may not have gone out. */
function isLostAnswer(error: unknown): boolean {
	return error instanceof TRPCClientError && !error.data;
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
			sendMessage: async (target, text, options) => {
				try {
					const { agent } = target;
					const result = agent
						? await client().sessionStatus.sendToAgentStart.mutate({
								requestId: options?.requestId ?? crypto.randomUUID(),
								workspaceId: target.workspaceId,
								terminalId: target.terminalId,
								agent,
								text,
							})
						: await client().sessionStatus.sendMessage.mutate({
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
					if (isMissingProcedureError(error)) {
						toast.error(
							t({
								message:
									"Not sent: the host on this Mac is too old to check who gets the message. Update the app.",
							}),
						);
					} else if (isLostAnswer(error)) {
						toast.error(
							t({
								message: `Delivery unknown: the host did not answer. Look in ${target.name} before you send again.`,
							}),
						);
					} else {
						toast.error(errorMessage(error));
					}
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
