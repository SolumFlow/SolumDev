import { useRouter } from "@tanstack/react-router";
import { useCallback } from "react";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import type { ForYouAction } from "renderer/routes/_authenticated/_dashboard/hooks/useForYouActions";
import { navigateToWorkspaceAndThen } from "renderer/routes/_authenticated/_dashboard/utils/workspace-navigation";
import { useCollections } from "renderer/routes/_authenticated/providers/CollectionsProvider";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import { runPaneLayoutOp } from "renderer/routes/_authenticated/utils/runPaneLayoutOp";
import { actionCommandLine } from "../../utils/actionCommandLine";
import { lastLinkInText } from "../../utils/lastLinkInText";

export interface StartedRun {
	workspaceId: string;
	terminalId: string;
}

/** The stream, not the screen: a long link wraps on screen and would come back cut. */
const TRANSCRIPT_CHARS = 20_000;

/** Starts an action's command in a new terminal tab and reads links from it. */
export function useRunActionCommand() {
	const { activeHostUrl } = useLocalHostService();
	const collections = useCollections();
	const router = useRouter();

	const client = useCallback(() => {
		if (!activeHostUrl) throw new Error("The host service does not answer");
		return getHostServiceClientByUrl(activeHostUrl);
	}, [activeHostUrl]);

	const run = useCallback(
		async (action: ForYouAction, workspaceId: string): Promise<StartedRun> => {
			const command = action.run?.command;
			if (!command) throw new Error("This action has no command");
			const terminalId = crypto.randomUUID();
			await client().terminal.createSession.mutate({
				terminalId,
				workspaceId,
				initialCommand: actionCommandLine(command, action.id),
			});
			await navigateToWorkspaceAndThen(workspaceId, router, () => {
				runPaneLayoutOp(collections, workspaceId, {
					type: "newTab",
					terminalId,
					focus: true,
				});
			});
			return { workspaceId, terminalId };
		},
		[client, collections, router],
	);

	const lastLink = useCallback(
		async (started: StartedRun): Promise<string | null> => {
			const transcript = await client().terminal.transcript.query({
				...started,
				maxChars: TRANSCRIPT_CHARS,
			});
			return lastLinkInText(transcript.text);
		},
		[client],
	);

	const openTerminal = useCallback(
		async (started: StartedRun) => {
			await navigateToWorkspaceAndThen(started.workspaceId, router, () => {
				runPaneLayoutOp(collections, started.workspaceId, {
					type: "newTab",
					terminalId: started.terminalId,
					focus: true,
				});
			});
		},
		[collections, router],
	);

	return { run, lastLink, openTerminal };
}
