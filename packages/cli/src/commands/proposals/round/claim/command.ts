import { randomUUID } from "node:crypto";
import { number, string } from "@superset/cli-framework";
import { readPublicEnv } from "@superset/shared/public-env";
import { command } from "../../../../lib/command";
import { resolveHostClient } from "../../../../lib/resolve-host-client";
import { callProposals } from "../../call-proposals";
import { describeNext, withHint } from "../describe-round-write";

export default command({
	description:
		"Reserve this week's research round, or go on with one that stopped halfway. Stop when the answer is running or finished",
	options: {
		type: string().desc("Kind of research (default: weekly)"),
		holder: string().desc(
			"Who holds the round (default: the calling terminal)",
		),
		minutes: number()
			.int()
			.min(5)
			.max(720)
			.desc("How long the round stays reserved without a sign (default: 120)"),
		timeZone: string().desc(
			"Time zone the week starts in, e.g. Europe/Brussels (default: the host's)",
		),
		host: string().desc("Host that keeps the round (default: this machine)"),
	},
	run: async ({ ctx, options }) => {
		const client = await resolveHostClient(ctx, options);
		const result = await callProposals(() =>
			client.proposals.rounds.claim.mutate({
				holder: options.holder ?? readPublicEnv("TERMINAL_ID") ?? randomUUID(),
				...(options.type ? { type: options.type } : {}),
				...(options.minutes ? { leaseMinutes: options.minutes } : {}),
				...(options.timeZone ? { timeZone: options.timeZone } : {}),
			}),
		);
		const { week, reportKey } = result.round;
		const message =
			result.kind === "claimed"
				? `You hold the round of ${week} (claim ${result.claimId}, report key ${reportKey}). ${describeNext(result.next)}`
				: result.kind === "running"
					? `Another session does the round of ${week}. Stop here.`
					: `The round of ${week} is finished. Stop here.`;
		return withHint(result, message);
	},
});
