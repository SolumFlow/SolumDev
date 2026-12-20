import type { DecisionCommand, Proposal } from "./proposal-schema";

export type SourceAnswer =
	| {
			kind: "confirmed" | "stale_revision" | "already_decided";
			proposal: Proposal;
	  }
	| { kind: "stale_generation" | "gone" }
	| { kind: "forbidden" };

export type SourceList =
	| {
			kind: "ok";
			proposals: Proposal[];
			/** Proposals that did not have the agreed shape. */
			dropped: number;
			lastRoundAt: string | null;
	  }
	| { kind: "forbidden" };

/** The request certainly never left this machine, so the choice may still change. */
export class DecisionNotSentError extends Error {
	override name = "DecisionNotSentError";
}

/** Any error other than `DecisionNotSentError` means: no answer, it may have arrived. */
export interface ProposalSource {
	readonly name: "fixture" | "solumflow";
	readonly accountId: string;
	list(): Promise<SourceList>;
	decide(command: DecisionCommand): Promise<SourceAnswer>;
}
