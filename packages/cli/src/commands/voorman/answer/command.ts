import { CLIError, positional, string } from "@superset/cli-framework";
import { readPublicEnv } from "@superset/shared/public-env";
import { command } from "../../../lib/command";
import { resolveHostClient } from "../../../lib/resolve-host-client";
import { callVoormanBoard } from "../call-voorman-board";

const STATUSES = ["taken", "done", "refused"] as const;

export default command({
	description:
		"Say what became of a request: taken (you work on it), done, or refused with the reason in --note",
	args: [
		positional("id")
			.required()
			.desc("Request id from `paradev voorman requests`"),
	],
	options: {
		status: string()
			.enum(...STATUSES)
			.required()
			.desc("taken, done or refused"),
		note: string().desc("One sentence the user sees, such as why you refused"),
		results: string().desc(
			'For a request with several PRs: a JSON list such as [{"pr":531,"status":"done"},{"pr":533,"status":"refused","answer":"the head changed"}]',
		),
		workspace: string().desc("A workspace of the project (default: this one)"),
		host: string().desc("Host the workspace lives on (default: this machine)"),
	},
	run: async ({ ctx, args, options }) => {
		const workspaceId = options.workspace ?? readPublicEnv("WORKSPACE_ID");
		if (!workspaceId) {
			throw new CLIError(
				"No project to answer in",
				"Run this in a Paradev terminal, or pass --workspace",
			);
		}
		if (options.status === "refused" && !options.note) {
			throw new CLIError(
				"A refusal needs a reason",
				"Pass --note with one sentence",
			);
		}
		let results: unknown;
		if (options.results) {
			try {
				results = JSON.parse(options.results);
			} catch {
				throw new CLIError("--results is no JSON", "Pass a JSON list");
			}
		}
		const client = await resolveHostClient(ctx, options);
		const request = await callVoormanBoard(() =>
			client.voormanBoard.answer.mutate({
				where: { workspaceId },
				id: args.id as string,
				status: options.status as (typeof STATUSES)[number],
				...(options.note ? { answer: options.note } : {}),
				...(results !== undefined ? { results: results as never } : {}),
			}),
		);
		return {
			data: request,
			message: `Request ${request.id} is ${request.status}.`,
		};
	},
});
