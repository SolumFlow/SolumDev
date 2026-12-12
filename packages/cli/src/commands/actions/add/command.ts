import { readFile } from "node:fs/promises";
import { CLIError, string } from "@superset/cli-framework";
import { readPublicEnv } from "@superset/shared/public-env";
import { command } from "../../../lib/command";
import { readStdin } from "../../../lib/plugins/inputs";
import { resolveHostClient } from "../../../lib/resolve-host-client";
import { callActions } from "../shared";

const EXAMPLE =
	'{"title":"Publish the client on npm","why":"The fix is in this release","need":"Your passkey for npm","after":"The session checks the published version","steps":["Press Run in terminal","Confirm with your passkey"],"minutes":5,"plan":"<plan folder>","blocksPhases":[9],"waitsFor":"release","source":{"label":"Task","url":"https://…"},"run":{"label":"Run in terminal","command":"bash scripts/publish.sh"},"secret":null}';

async function readAction(file?: string | null): Promise<unknown> {
	const text = file ? await readFile(file, "utf8") : await readStdin();
	if (!text?.trim()) {
		throw new CLIError(
			"No action given",
			`Pipe the action in as JSON or pass --file. Example:\n${EXAMPLE}`,
		);
	}
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch (error) {
		throw new CLIError(
			"The action is not valid JSON",
			error instanceof Error ? error.message : String(error),
		);
	}
	if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
		throw new CLIError(
			"The action must be one JSON object",
			`Example:\n${EXAMPLE}`,
		);
	}
	return parsed;
}

export default command({
	description:
		"Put down an action only the user can do. Reads JSON from stdin or --file. It shows in the For you tab; when the user closes it, the reply arrives in the asking terminal as one new message",
	options: {
		file: string().desc("Read the action JSON from this file instead of stdin"),
		workspace: string().desc(
			"Workspace of the session that asks (default: the calling terminal's)",
		),
		terminal: string().desc(
			"Terminal that receives the reply (default: the calling terminal)",
		),
		createdBy: string()
			.enum("agent", "voorman")
			.desc("Who puts it down: the agent, or the foreman (default: agent)"),
		host: string().desc("Host the workspace lives on (default: this machine)"),
	},
	run: async ({ ctx, options }) => {
		const workspaceId = options.workspace ?? readPublicEnv("WORKSPACE_ID");
		const terminalId = options.terminal ?? readPublicEnv("TERMINAL_ID");
		if (!workspaceId || !terminalId) {
			throw new CLIError(
				"No session to send the reply to",
				"Run this in a Paradev terminal, or pass --workspace and --terminal",
			);
		}
		const action = await readAction(options.file);
		const client = await resolveHostClient(ctx, options);
		const result = await callActions("add", () =>
			client.sessionActions.add.mutate({
				workspaceId,
				terminalId,
				createdBy:
					(options.createdBy as "agent" | "voorman" | null) ?? undefined,
				action: action as never,
			}),
		);
		return {
			data: { ...result, workspaceId, terminalId },
			message: result.notified
				? `Action ${result.id} is in For you.`
				: `Action ${result.id} is in For you, but no notification was shown.`,
		};
	},
});
