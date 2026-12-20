import { number, string } from "@superset/cli-framework";
import { command } from "../../../../lib/command";
import { resolveHostClient } from "../../../../lib/resolve-host-client";
import { callProposals } from "../../call-proposals";
import { assertWritten, describeNext, withHint } from "../describe-round-write";

export default command({
	description: "Keep the round reserved while the research still runs",
	options: {
		claim: string().required().desc("Claim id from `round claim`"),
		minutes: number()
			.int()
			.min(5)
			.max(720)
			.desc("How long from now (default: 120)"),
		host: string().desc("Host that keeps the round (default: this machine)"),
	},
	run: async ({ ctx, options }) => {
		const client = await resolveHostClient(ctx, options);
		const result = await callProposals(() =>
			client.proposals.rounds.heartbeat.mutate({
				claimId: options.claim,
				...(options.minutes ? { leaseMinutes: options.minutes } : {}),
			}),
		);
		assertWritten(result);
		return withHint(result, describeNext(result.next));
	},
});
