import { join } from "node:path";
import { z } from "zod";
import { readAccountFile, updateAccountFile } from "./account-files";
import { FIXTURE_ACCOUNT, FIXTURE_PROPOSALS } from "./fixture-proposals";
import {
	type DecisionCommand,
	type Proposal,
	parseProposals,
	proposalSchema,
} from "./proposal-schema";
import {
	DecisionNotSentError,
	type ProposalSource,
	type SourceAnswer,
	type SourceList,
} from "./proposal-source";
import { localDate, mayDecide, proposalState } from "./proposal-transitions";

const stateSchema = z.object({
	lastRoundAt: z.string().nullable(),
	proposals: z.array(z.unknown()),
	/** Which command made which decision, kept for as long as the proposal. */
	handled: z.record(z.string(), z.string()),
	planOrders: z.array(
		z.object({ orderId: z.string(), proposalId: z.string() }),
	),
});

export type FixtureState = z.infer<typeof stateSchema>;

/** `answer-lost` handles the decision and then says nothing, as a dropped connection does. */
export type FixtureFault = "offline" | "answer-lost" | "no-access";

const INITIAL: FixtureState = {
	lastRoundAt: "2026-12-14T06:24:00-03:00",
	proposals: FIXTURE_PROPOSALS,
	handled: {},
	planOrders: [],
};

/** Behaves as the agreed source does, with its own file and nothing outside this machine. */
export class FixtureProposalSource implements ProposalSource {
	readonly name = "fixture";
	readonly accountId = FIXTURE_ACCOUNT;
	fault: FixtureFault | null = null;
	private readonly path: string;

	constructor(
		organizationDir: string,
		private readonly now: () => number = Date.now,
	) {
		this.path = join(organizationDir, "fixture-source.json");
	}

	async state(): Promise<FixtureState> {
		const read = await readAccountFile(this.path, stateSchema);
		return read.kind === "ok" ? read.value : INITIAL;
	}

	async replaceProposals(proposals: unknown[]): Promise<void> {
		await updateAccountFile(this.path, stateSchema, INITIAL, (state) => ({
			value: { ...state, proposals },
			result: undefined,
		}));
	}

	async list(): Promise<SourceList> {
		if (this.fault === "offline") throw new Error("The fixture is offline");
		if (this.fault === "no-access") return { kind: "forbidden" };
		const state = await this.state();
		return {
			kind: "ok",
			...parseProposals(state.proposals, this.accountId),
			lastRoundAt: state.lastRoundAt,
		};
	}

	async decide(command: DecisionCommand): Promise<SourceAnswer> {
		if (this.fault === "offline") {
			throw new DecisionNotSentError("The fixture is offline");
		}
		if (this.fault === "no-access") return { kind: "forbidden" };
		const answer = await updateAccountFile(
			this.path,
			stateSchema,
			INITIAL,
			(state) => this.handle(state, command),
		);
		if (this.fault === "answer-lost") throw new Error("The answer got lost");
		return answer;
	}

	private handle(
		state: FixtureState,
		command: DecisionCommand,
	): { value: FixtureState; result: SourceAnswer } {
		const proposals = state.proposals.flatMap((raw) => {
			const parsed = proposalSchema.safeParse(raw);
			return parsed.success ? [parsed.data] : [];
		});
		const proposal = proposals.find(
			(one) => one.proposalId === command.proposalId,
		);
		const same = (result: SourceAnswer) => ({ value: state, result });
		if (!proposal) return same({ kind: "gone" });
		if (state.handled[command.commandId] === proposal.proposalId) {
			return same({ kind: "confirmed", proposal });
		}
		if (!proposal.canDecide) return same({ kind: "forbidden" });
		if (proposal.generation !== command.generation) {
			return same({ kind: "stale_generation" });
		}
		if (proposal.revision !== command.expectedRevision) {
			return same({ kind: "stale_revision", proposal });
		}
		const current = proposalState(proposal, localDate(this.now()));
		if (!mayDecide(current, command.decision)) {
			return same({ kind: "already_decided", proposal });
		}
		const decided: Proposal = {
			...proposal,
			decision: command.decision,
			decidedBy: "Testgebruiker",
			decidedAt: new Date(this.now()).toISOString(),
			decisionCommandId: command.commandId,
			revisitAt: command.revisitAt ?? null,
			revisitWhen: command.revisitWhen ?? null,
			answer: command.answer ?? proposal.answer ?? null,
		};
		return {
			value: {
				...state,
				proposals: state.proposals.map((raw) =>
					(raw as { proposalId?: unknown }).proposalId === proposal.proposalId
						? decided
						: raw,
				),
				handled: {
					...state.handled,
					[command.commandId]: proposal.proposalId,
				},
				planOrders:
					command.decision === "plan"
						? [
								...state.planOrders,
								{
									orderId: `plan-${proposal.proposalId}-${proposal.revision}`,
									proposalId: proposal.proposalId,
								},
							]
						: state.planOrders,
			},
			result: { kind: "confirmed", proposal: decided },
		};
	}
}
