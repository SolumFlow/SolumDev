import { positional, string } from "@superset/cli-framework";
import { command } from "../../../lib/command";
import { resolveHostClient } from "../../../lib/resolve-host-client";
import { callQuestions } from "../shared";

export default command({
	description: "Withdraw open questions that were asked with `questions ask`",
	args: [positional("id").required().desc("The id `questions ask` returned")],
	options: {
		host: string().desc("Host the questions live on (default: this machine)"),
	},
	run: async ({ ctx, args, options }) => {
		const id = args.id as string;
		const client = await resolveHostClient(ctx, options);
		await callQuestions("cancel", () =>
			client.sessionQuestions.cancel.mutate({ id }),
		);
		return { data: { id, cancelled: true }, message: "Questions withdrawn" };
	},
});
