import { positional, string } from "@superset/cli-framework";
import { command } from "../../../lib/command";
import { resolveHostClient } from "../../../lib/resolve-host-client";
import { callActions } from "../shared";

export default command({
	description:
		"Close an action as done without a reply to the session, for instance after closing its source task",
	args: [positional("id").required().desc("The id `actions add` returned")],
	options: {
		note: string().desc("Why, kept with the action"),
		host: string().desc("Host the action lives on (default: this machine)"),
	},
	run: async ({ ctx, args, options }) => {
		const id = args.id as string;
		const client = await resolveHostClient(ctx, options);
		await callActions("done", () =>
			client.sessionActions.complete.mutate({
				id,
				notify: false,
				...(options.note ? { note: options.note } : {}),
			}),
		);
		return { data: { id, done: true }, message: "Action closed as done" };
	},
});
