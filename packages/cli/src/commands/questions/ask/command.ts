import { readFile } from "node:fs/promises";
import { CLIError, string } from "@superset/cli-framework";
import { readPublicEnv } from "@superset/shared/public-env";
import { command } from "../../../lib/command";
import { readStdin } from "../../../lib/plugins/inputs";
import { resolveHostClient } from "../../../lib/resolve-host-client";
import { callQuestions } from "../shared";

const EXAMPLE =
	'{"questions":[{"header":"Limit","question":"How many rules?","why":"Each rule costs time per mail","need":"A limit for the rules","after":"The session sets the limit and goes on","link":{"label":"Mock-up","url":"https://…"},"options":[{"label":"50","description":"Well above current use","recommended":true},{"label":"100"}]}]}';

const DEPRECATED =
	'`questions ask` goes away: ask in your own session, in Claude Code with AskUserQuestion. The header "Mock-up" and an https address in the question show it in the For you tab.';

async function readQuestions(file?: string | null): Promise<unknown> {
	const text = file ? await readFile(file, "utf8") : await readStdin();
	if (!text?.trim()) {
		throw new CLIError(
			"No questions given",
			`Pipe the questions in as JSON or pass --file. Example:\n${EXAMPLE}`,
		);
	}
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch (error) {
		throw new CLIError(
			"The questions are not valid JSON",
			error instanceof Error ? error.message : String(error),
		);
	}
	const questions = (parsed as { questions?: unknown } | null)?.questions;
	if (!Array.isArray(questions)) {
		throw new CLIError(
			'The JSON needs a "questions" array',
			`Example:\n${EXAMPLE}`,
		);
	}
	return questions;
}

export default command({
	description:
		"Deprecated: ask in your own session instead, in Claude Code with AskUserQuestion. Asks the user up to 4 multiple-choice questions in the desktop app. Reads JSON from stdin or --file. Give a question about a mock-up, page or pull request its `link`, so the user can open it from the question. The answers arrive in the asking terminal as one new message, so end your turn after asking",
	options: {
		file: string().desc(
			"Read the questions JSON from this file instead of stdin",
		),
		workspace: string().desc(
			"Workspace of the session that asks (default: the calling terminal's)",
		),
		terminal: string().desc(
			"Terminal that receives the answers (default: the calling terminal)",
		),
		askedBy: string()
			.enum("agent", "voorman")
			.desc(
				"Who asks: the agent itself, or the foreman for a session (default: agent)",
			),
		host: string().desc("Host the workspace lives on (default: this machine)"),
	},
	run: async ({ ctx, options }) => {
		const workspaceId = options.workspace ?? readPublicEnv("WORKSPACE_ID");
		const terminalId = options.terminal ?? readPublicEnv("TERMINAL_ID");
		if (!workspaceId || !terminalId) {
			throw new CLIError(
				"No session to send the answers to",
				"Run this in a Paradev terminal, or pass --workspace and --terminal",
			);
		}
		const questions = await readQuestions(options.file);
		const client = await resolveHostClient(ctx, options);
		const result = await callQuestions("ask", () =>
			client.sessionQuestions.ask.mutate({
				workspaceId,
				terminalId,
				askedBy: (options.askedBy as "agent" | "voorman" | null) ?? undefined,
				questions: questions as never,
			}),
		);
		// The foreman asks for sessions on machines whose window the user cannot see.
		const warning = options.askedBy === "voorman" ? undefined : DEPRECATED;
		const sent = result.notified
			? `Questions ${result.id} are in Paradev. End your turn; the answer arrives as a new message.`
			: `Questions ${result.id} are in Paradev, but no notification was shown. End your turn; the answer arrives as a new message.`;
		return {
			data: { ...result, workspaceId, terminalId, ...(warning && { warning }) },
			message: warning ? `${sent}\n${warning}` : sent,
		};
	},
});
