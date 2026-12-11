import { number, positional, string } from "@superset/cli-framework";
import { command } from "../../../lib/command";
import { resolveHostClient } from "../../../lib/resolve-host-client";
import { callActions } from "../shared";

export default command({
	description:
		"Report how the command of an action ended. The For you tab types this after the command it runs",
	args: [positional("id").required().desc("The id of the action")],
	options: {
		exit: number().required().desc("Exit code of the command"),
		host: string().desc("Host the action lives on (default: this machine)"),
	},
	run: async ({ ctx, args, options }) => {
		const id = args.id as string;
		const exitCode = options.exit as number;
		const client = await resolveHostClient(ctx, options);
		await callActions("ran", () =>
			client.sessionActions.recordRun.mutate({ id, exitCode }),
		);
		return {
			data: { id, exitCode },
			message:
				exitCode === 0
					? "Reported to For you: done without error"
					: `Reported to For you: stopped with error ${exitCode}`,
		};
	},
});
