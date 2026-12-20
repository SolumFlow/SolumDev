import { number, string } from "@superset/cli-framework";
import { command } from "../../../../lib/command";
import { resolveHostClient } from "../../../../lib/resolve-host-client";
import { callProposals } from "../../call-proposals";
import { assertWritten, withHint } from "../describe-round-write";

export default command({
	description:
		"Close the round once the report and every task are recorded. It then shows in the For you tab",
	options: {
		claim: string().required().desc("Claim id from `round claim`"),
		usage: number()
			.min(0)
			.max(100)
			.desc("Part of the weekly allowance this round took, in percent"),
		host: string().desc("Host that keeps the round (default: this machine)"),
	},
	run: async ({ ctx, options }) => {
		const client = await resolveHostClient(ctx, options);
		const result = await callProposals(() =>
			client.proposals.rounds.finish.mutate({
				claimId: options.claim,
				...(options.usage != null ? { usagePercent: options.usage } : {}),
			}),
		);
		assertWritten(result);
		return withHint(result, `The round of ${result.round.week} is finished.`);
	},
});
