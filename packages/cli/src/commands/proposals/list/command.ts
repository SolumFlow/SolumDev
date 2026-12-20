import { string, table } from "@superset/cli-framework";
import { command } from "../../../lib/command";
import { resolveHostClient } from "../../../lib/resolve-host-client";
import { callProposals } from "../call-proposals";

export default command({
	description:
		"List the proposals with their recognition key and decision, to compare new ideas with",
	options: {
		host: string().desc("Host the proposals live on (default: this machine)"),
	},
	display: (data) =>
		table(
			(data as Record<string, unknown>[]).map((proposal) => ({
				id: proposal.id,
				state: proposal.state,
				title: proposal.title,
				key: proposal.recognitionKey ?? "",
			})),
			["id", "state", "title", "key"],
			["ID", "STATE", "TITLE", "RECOGNITION KEY"],
		),
	run: async ({ ctx, options }) => {
		const client = await resolveHostClient(ctx, options);
		const { list } = await callProposals(() => client.proposals.list.query());
		return {
			data: (list?.proposals ?? []).map(({ proposal, state }) => ({
				id: proposal.proposalId,
				state,
				title: proposal.title,
				recognitionKey: proposal.recognitionKey ?? null,
				revision: proposal.revision,
				revisitAt: proposal.revisitAt ?? null,
				revisitWhen: proposal.revisitWhen ?? null,
			})),
		};
	},
});
