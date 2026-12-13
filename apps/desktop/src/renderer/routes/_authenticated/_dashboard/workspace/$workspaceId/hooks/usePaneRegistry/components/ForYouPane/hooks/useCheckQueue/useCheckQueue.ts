import { useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { toast } from "@superset/ui/sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useCallback, useMemo, useState } from "react";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { navigateToWorkspaceAndThen } from "renderer/routes/_authenticated/_dashboard/utils/workspace-navigation";
import { useCollections } from "renderer/routes/_authenticated/providers/CollectionsProvider";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import { runPaneLayoutOp } from "renderer/routes/_authenticated/utils/runPaneLayoutOp";
import { keepWithinProject } from "../../utils/keepWithinProject";
import type { PendingChange } from "./types";
import {
	isOldHost,
	queueStatusOf,
	statusOrOldHost,
} from "./utils/queueStatusOf";

/** How often the open Checks tab reads the queue; chosen after measuring one read. */
export const CHECK_QUEUE_REFRESH_MS = 5_000;
/** The host answers warnings from a read up to five minutes old. */
const WARNINGS_REFRESH_MS = 60_000;
const STATUS_REFRESH_MS = 60_000;

/** The cache key of the queue's full read; plan views read the same answer. */
export function checkQueueReadKey(
	hostUrl: string | null | undefined,
	projectId: string | null,
) {
	return ["check-queue", "read", hostUrl, projectId] as const;
}

/**
 * The project's check queue. It reads every few seconds only while the
 * Checks tab shows and the window is visible; otherwise it asks only for
 * the count and the warnings. An open plan reads it too, for the attempts
 * of its PRs; both share one read.
 */
export function useCheckQueue(
	projectId: string | null,
	workspaceId: string,
	showing: boolean,
	planOpen = false,
) {
	const { t } = useLingui();
	const { activeHostUrl } = useLocalHostService();
	const queryClient = useQueryClient();
	const collections = useCollections();
	const router = useRouter();
	const [pending, setPending] = useState<PendingChange | null>(null);
	const enabled = !!activeHostUrl && !!projectId;
	const client = useCallback(() => {
		if (!activeHostUrl) throw new Error("The host service does not answer");
		return getHostServiceClientByUrl(activeHostUrl).checkQueue;
	}, [activeHostUrl]);

	const statusKey = useMemo(
		() => ["check-queue", "status", activeHostUrl, projectId],
		[activeHostUrl, projectId],
	);
	const status = useQuery({
		queryKey: statusKey,
		enabled,
		queryFn: () =>
			statusOrOldHost(() =>
				client().status.query({ projectId: projectId ?? "" }),
			),
		refetchInterval: STATUS_REFRESH_MS,
		placeholderData: keepWithinProject(projectId),
	});
	const allowed = status.data?.state === "allowed";

	const readKey = useMemo(
		() => checkQueueReadKey(activeHostUrl, projectId),
		[activeHostUrl, projectId],
	);
	const reading = useQuery({
		queryKey: readKey,
		enabled: enabled && allowed && (showing || planOpen),
		queryFn: () => client().read.query({ projectId: projectId ?? "" }),
		refetchInterval: CHECK_QUEUE_REFRESH_MS,
		refetchIntervalInBackground: false,
		placeholderData: keepWithinProject(projectId),
	});

	const warnings = useQuery({
		queryKey: ["check-queue", "warnings", activeHostUrl, projectId],
		enabled: enabled && allowed,
		queryFn: () => client().warnings.query({ projectId: projectId ?? "" }),
		refetchInterval: WARNINGS_REFRESH_MS,
		refetchIntervalInBackground: false,
		placeholderData: keepWithinProject(projectId),
	});

	const allow = useCallback(async () => {
		if (status.data?.state !== "ask" || !projectId) return;
		try {
			await client().allow.mutate({ projectId, hash: status.data.hash });
		} catch (error) {
			toast.error(errorMessage(error));
		}
		await queryClient.invalidateQueries({ queryKey: statusKey });
	}, [client, projectId, queryClient, status.data, statusKey]);

	const change = useCallback(
		async (next: PendingChange) => {
			if (!projectId) return;
			setPending(next);
			try {
				if (next.kind === "cancel") {
					await client().cancel.mutate({ projectId, entryId: next.entryId });
				} else if ("toFront" in next) {
					await client().move.mutate({
						projectId,
						entryId: next.entryId,
						toFront: true,
					});
				} else {
					await client().move.mutate({
						projectId,
						entryId: next.entryId,
						before: next.before,
					});
				}
				await queryClient.refetchQueries({ queryKey: readKey });
			} catch (error) {
				toast.error(
					next.kind === "cancel"
						? t({ message: "The check was not cancelled" })
						: t({ message: "The check was not moved" }),
					{ description: errorMessage(error) },
				);
			} finally {
				setPending(null);
			}
		},
		[client, projectId, queryClient, readKey, t],
	);

	const openLog = useCallback(
		async (logId: string) => {
			if (!projectId) return;
			try {
				const { cwd, command } = await client().logCommand.query({
					projectId,
					logId,
				});
				const terminalId = crypto.randomUUID();
				await getHostServiceClientByUrl(
					activeHostUrl ?? "",
				).terminal.createSession.mutate({
					terminalId,
					workspaceId,
					initialCommand: `cd '${cwd.replace(/'/g, `'\\''`)}' && ${command}`,
				});
				await navigateToWorkspaceAndThen(workspaceId, router, () => {
					runPaneLayoutOp(collections, workspaceId, {
						type: "newTab",
						terminalId,
						focus: true,
					});
				});
			} catch (error) {
				toast.error(errorMessage(error));
			}
		},
		[activeHostUrl, client, collections, projectId, router, workspaceId],
	);

	const retest = useCallback(
		async (target: { replaces: string; task: string; commit: string }) => {
			if (!projectId) return false;
			try {
				await client().retest.mutate({
					projectId,
					...target,
					requestId: crypto.randomUUID(),
				});
				await queryClient.refetchQueries({ queryKey: readKey });
				return true;
			} catch (error) {
				toast.error(t({ message: "The check did not start again" }), {
					description: isOldHost(error)
						? t({
								message:
									"This host is too old to start a check again. Update the Paradev app on it.",
							})
						: errorMessage(error),
				});
				return false;
			}
		},
		[client, projectId, queryClient, readKey, t],
	);

	const refetchStatus = status.refetch;
	const retryStatus = useCallback(() => void refetchStatus(), [refetchStatus]);
	const view = useMemo(
		() =>
			queueStatusOf({
				hasHost: !!activeHostUrl,
				answer: status.data,
				failure: status.isError ? errorMessage(status.error) : null,
			}),
		[activeHostUrl, status.data, status.isError, status.error],
	);

	return useMemo(
		() => ({
			status: view,
			retryStatus,
			reading: reading.data,
			readError: reading.error ? errorMessage(reading.error) : null,
			warnings: warnings.data?.warnings ?? [],
			count: warnings.data?.checks ?? null,
			pending,
			allow,
			change,
			openLog,
			retest,
		}),
		[
			view,
			retryStatus,
			reading.data,
			reading.error,
			warnings.data,
			pending,
			allow,
			change,
			openLog,
			retest,
		],
	);
}

export type CheckQueueState = ReturnType<typeof useCheckQueue>;
