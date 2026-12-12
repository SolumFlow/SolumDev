import { boolean, CLIError, string } from "@superset/cli-framework";
import { readPublicEnv } from "@superset/shared/public-env";
import { command } from "../../../lib/command";
import { resolveHostClient } from "../../../lib/resolve-host-client";
import { callVoormanBoard } from "../call-voorman-board";

export default command({
	description:
		"List what the desktop app asked the voorman, oldest first. Each request has a kind, a target (plan, phase, PR and the head the user saw) and an id",
	options: {
		all: boolean().desc("Also the requests he already answered"),
		workspace: string().desc("A workspace of the project (default: this one)"),
		host: string().desc("Host the workspace lives on (default: this machine)"),
	},
	run: async ({ ctx, options }) => {
		const workspaceId = options.workspace ?? readPublicEnv("WORKSPACE_ID");
		if (!workspaceId) {
			throw new CLIError(
				"No project to read",
				"Run this in a Paradev terminal, or pass --workspace",
			);
		}
		const client = await resolveHostClient(ctx, options);
		const board = await callVoormanBoard(() =>
			client.voormanBoard.read.query({ workspaceId }),
		);
		const requests = options.all
			? board.requests
			: board.requests.filter(
					(request) => request.status === "open" || request.status === "taken",
				);
		return {
			data: requests,
			message:
				requests.length === 0
					? "No open requests."
					: requests
							.map((request) => {
								const target = request.target;
								const parts = [
									target.plan,
									target.phase != null ? `phase ${target.phase}` : null,
									target.pr != null ? `PR #${target.pr}` : null,
									target.head ? `head ${target.head.slice(0, 7)}` : null,
									...(request.more ?? []).map(
										(item) =>
											`then PR #${item.pr}${item.head ? ` head ${item.head.slice(0, 7)}` : ""}`,
									),
								].filter(Boolean);
								return `${request.id}  ${request.kind}  ${parts.join(" · ")}  (${request.status})`;
							})
							.join("\n"),
		};
	},
});
