import { positional, string } from "@superset/cli-framework";
import { command } from "../../../lib/command";
import { resolveHostClient } from "../../../lib/resolve-host-client";
import { callActions } from "../shared";

export default command({
	description: "Withdraw an action that is no longer needed",
	args: [positional("id").required().desc("The id `actions add` returned")],
	options: {
		note: string().desc("Why, kept with the action"),
		host: string().desc("Host the action lives on (default: this machine)"),
	},
	run: async ({ ctx, args, options }) => {
		const id = args.id as string;
		const client = await resolveHostClient(ctx, options);
		await callActions("cancel", () =>
			client.sessionActions.cancel.mutate({
				id,
				notify: false,
				...(options.note ? { note: options.note } : {}),
			}),
		);
		return { data: { id, cancelled: true }, message: "Action withdrawn" };
	},
});
