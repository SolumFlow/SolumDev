import { boolean, string, table } from "@superset/cli-framework";
import { command } from "../../../lib/command";
import { resolveHostClient } from "../../../lib/resolve-host-client";
import { callActions } from "../shared";

export default command({
	description:
		"List open actions, or with --answered the closed ones whose reply never reached the asking session",
	options: {
		answered: boolean().desc(
			"Closed actions whose reply was not delivered, for the foreman to pick up",
		),
		plan: string().desc("Only the actions of this plan folder"),
		project: string().desc("Only the actions of this project id"),
		host: string().desc("Host the actions live on (default: this machine)"),
	},
	display: (data) =>
		table(
			(data as Record<string, unknown>[]).map((action) => ({
				id: action.id,
				status: action.status,
				title: action.title,
				plan: action.plan ?? "",
				note: action.note ?? "",
				secret: action.secretRef ?? "",
			})),
			["id", "status", "title", "plan", "note", "secret"],
			["ID", "STATUS", "TITLE", "PLAN", "NOTE", "SECRET"],
		),
	run: async ({ ctx, options }) => {
		const client = await resolveHostClient(ctx, options);
		const { actions } = await callActions("list", () =>
			client.sessionActions.list.query({
				...(options.answered ? { answered: true } : {}),
				...(options.plan ? { plan: options.plan } : {}),
				...(options.project ? { projectId: options.project } : {}),
			}),
		);
		return { data: actions };
	},
});
