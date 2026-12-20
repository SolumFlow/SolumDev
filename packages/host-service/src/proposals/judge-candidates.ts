import type { Proposal } from "./proposal-schema";
import type { ProposalState } from "./proposal-transitions";
import type { ProposalCandidate } from "./research-report";

export interface KnownProposal {
	proposal: Pick<Proposal, "proposalId" | "recognitionKey" | "decision">;
	/** Unknown when the decision is kept where this host cannot read it. */
	state: ProposalState | "unknown";
}

export type SkipReason =
	| "already-open"
	| "parked"
	| "declined"
	| "planned"
	| "offered-before"
	| "twice-in-report";

export interface JudgedCandidate {
	recognitionKey: string;
	title: string;
	/** Null when it may be offered. */
	skipped: SkipReason | null;
	/** The proposal from before that it repeats or brings back. */
	earlierProposalId: string | null;
}

/** Case, accents and punctuation do not make another idea. */
export function normalizeRecognitionKey(key: string): string {
	return key
		.normalize("NFKD")
		.replace(/\p{M}/gu, "")
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, " ")
		.trim();
}

const REASON: Record<KnownProposal["state"], SkipReason> = {
	open: "already-open",
	discuss: "already-open",
	later: "parked",
	plan: "planned",
	decline: "declined",
	unknown: "offered-before",
};

const MAY_RETURN: readonly KnownProposal["state"][] = ["decline", "unknown"];

/** A declined proposal comes back only when the report names it with new evidence. */
export function judgeCandidates(
	candidates: readonly ProposalCandidate[],
	known: readonly KnownProposal[],
): JudgedCandidate[] {
	const seen = new Set<string>();
	return candidates.map((candidate) => {
		const key = normalizeRecognitionKey(candidate.recognitionKey);
		const judged = (
			skipped: SkipReason | null,
			earlier: KnownProposal | null = null,
		): JudgedCandidate => ({
			recognitionKey: candidate.recognitionKey,
			title: candidate.title,
			skipped,
			earlierProposalId: earlier?.proposal.proposalId ?? null,
		});
		if (seen.has(key)) return judged("twice-in-report");
		seen.add(key);

		const earlier = known.filter(
			({ proposal }) =>
				proposal.proposalId === candidate.reopens?.proposalId ||
				(proposal.recognitionKey &&
					normalizeRecognitionKey(proposal.recognitionKey) === key),
		);
		const blocking = earlier.find(({ state }) => !MAY_RETURN.includes(state));
		if (blocking) return judged(REASON[blocking.state], blocking);
		const returning =
			earlier.find(
				({ proposal }) => proposal.proposalId === candidate.reopens?.proposalId,
			) ?? earlier[0];
		if (!returning) return judged(null);
		return judged(
			returning.proposal.proposalId === candidate.reopens?.proposalId
				? null
				: REASON[returning.state],
			returning,
		);
	});
}
