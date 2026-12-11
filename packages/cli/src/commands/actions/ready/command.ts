import { positional, string } from "@superset/cli-framework";
import { command } from "../../../lib/command";
import { resolveHostClient } from "../../../lib/resolve-host-client";
import { callActions } from "../shared";

export default command({
	description:
		"Mark an action that waited (for a release, for instance) as ready to do now",
	args: [positional("id").required().desc("The id `actions add` returned")],
	options: {
		host: string().desc("Host the action lives on (default: this machine)"),
	},
	run: async ({ ctx, args, options }) => {
		const id = args.id as string;
		const client = await resolveHostClient(ctx, options);
		await callActions("ready", () =>
			client.sessionActions.ready.mutate({ id }),
		);
		return { data: { id, ready: true }, message: "Action is ready" };
	},
});
