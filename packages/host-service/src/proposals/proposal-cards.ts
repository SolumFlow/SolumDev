import { z } from "zod";
import {
	readAccountFile,
	removeAccountFile,
	updateAccountFile,
} from "./account-files";
import { type Proposal, proposalSchema } from "./proposal-schema";

export const MAX_CARDS = 100;

const cardsSchema = z.object({
	readAt: z.number().nullable(),
	lastRoundAt: z.string().nullable(),
	dropped: z.number().int().min(0),
	cards: z.array(
		z.object({
			proposal: proposalSchema,
			/** When an answer to a decision set this card; null when a list did. */
			answeredAt: z.number().nullable(),
		}),
	),
});

export type ProposalCards = z.infer<typeof cardsSchema>;

const EMPTY: ProposalCards = {
	readAt: null,
	lastRoundAt: null,
	dropped: 0,
	cards: [],
};

/** The last proposals that were read, for when the source does not answer. */
export class ProposalCardsFile {
	constructor(private readonly path: string) {}

	async read(): Promise<ProposalCards> {
		const read = await readAccountFile(this.path, cardsSchema);
		return read.kind === "ok" ? read.value : EMPTY;
	}

	/** A list that started before an answer came in does not undo that answer. */
	saveList(
		list: {
			proposals: Proposal[];
			dropped: number;
			lastRoundAt: string | null;
		},
		startedAt: number,
	): Promise<ProposalCards> {
		return updateAccountFile(this.path, cardsSchema, EMPTY, (current) => {
			const newer = new Map(
				current.cards
					.filter(
						(card) => card.answeredAt !== null && card.answeredAt >= startedAt,
					)
					.map((card) => [card.proposal.proposalId, card]),
			);
			const value: ProposalCards = {
				readAt: startedAt,
				lastRoundAt: list.lastRoundAt,
				dropped: list.dropped,
				cards: list.proposals
					.slice(0, MAX_CARDS)
					.map(
						(proposal) =>
							newer.get(proposal.proposalId) ?? { proposal, answeredAt: null },
					),
			};
			return { value, result: value };
		});
	}

	saveAnswer(proposal: Proposal, answeredAt: number): Promise<void> {
		return updateAccountFile(this.path, cardsSchema, EMPTY, (current) => ({
			value: {
				...current,
				cards: current.cards.map((card) =>
					card.proposal.proposalId === proposal.proposalId
						? { proposal, answeredAt }
						: card,
				),
			},
			result: undefined,
		}));
	}

	remove(proposalId: string): Promise<void> {
		return updateAccountFile(this.path, cardsSchema, EMPTY, (current) => ({
			value: {
				...current,
				cards: current.cards.filter(
					(card) => card.proposal.proposalId !== proposalId,
				),
			},
			result: undefined,
		}));
	}

	clear(): Promise<void> {
		return removeAccountFile(this.path);
	}
}
