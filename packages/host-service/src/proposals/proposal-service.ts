import { join } from "node:path";
import { safeDir } from "./account-files";
import {
	DecisionOutbox,
	mayChange,
	type PendingDecision,
} from "./decision-outbox";
import { ProposalCardsFile } from "./proposal-cards";
import {
	type DecisionCommand,
	isSameChoice,
	type Proposal,
} from "./proposal-schema";
import {
	DecisionNotSentError,
	type ProposalSource,
	type SourceAnswer,
	type SourceList,
} from "./proposal-source";
import {
	localDate,
	mayDecide,
	type ProposalState,
	proposalState,
} from "./proposal-transitions";

/** How long a choice made with `send: false` can be undone. */
export const CHOICE_HOLD_MS = 8_000;

export interface WaitingChoice {
	commandId: string;
	/** The version the user chose on. */
	expectedRevision: number;
	generation: number;
	decision: DecisionCommand["decision"];
	answer: string | null;
	reason: string | null;
	revisitAt: string | null;
	revisitWhen: string | null;
	createdAt: number;
	/** The host sends the choice at this time; null when it was offered at once. */
	heldUntil: number | null;
	/** False when it may already have reached the source. */
	mayChange: boolean;
}

export interface ListedProposal {
	proposal: Proposal;
	state: ProposalState;
	/** A choice the source has not confirmed yet. */
	pending: WaitingChoice | null;
}

export interface ProposalList {
	accountId: string;
	reachable: boolean;
	/** False when the source says this person may not read proposals. */
	allowed: boolean;
	readAt: number | null;
	lastRoundAt: string | null;
	dropped: number;
	/** An unreadable file with waiting choices was set aside; nothing of it was sent. */
	choicesLost: boolean;
	proposals: ListedProposal[];
}

export type DecideResult =
	| {
			kind: "confirmed" | "stale_revision" | "already_decided";
			proposal: Proposal;
	  }
	| { kind: "forbidden"; proposal: Proposal | null }
	| { kind: "stale_generation" | "gone" | "unknown_proposal" | "date_passed" }
	| {
			kind: "pending";
			why: "held" | "not_sent" | "no_answer";
			pending: WaitingChoice;
	  }
	/** Another choice for this proposal waits and may already have arrived. */
	| { kind: "other_choice_waits"; pending: WaitingChoice };

function waitingChoice(pending: PendingDecision): WaitingChoice {
	const { command } = pending;
	return {
		commandId: command.commandId,
		expectedRevision: command.expectedRevision,
		generation: command.generation,
		decision: command.decision,
		answer: command.answer ?? null,
		reason: command.reason ?? null,
		revisitAt: command.revisitAt ?? null,
		revisitWhen: command.revisitWhen ?? null,
		createdAt: pending.createdAt,
		heldUntil: pending.heldUntil,
		mayChange: mayChange(pending),
	};
}

export class ProposalService {
	private readonly cards: ProposalCardsFile;
	private readonly outbox: DecisionOutbox;

	constructor(
		organizationDir: string,
		private readonly source: ProposalSource,
		private readonly now: () => number = Date.now,
	) {
		const dir = safeDir(organizationDir, source.name, source.accountId);
		this.cards = new ProposalCardsFile(join(dir, "cards.json"));
		this.outbox = new DecisionOutbox(join(dir, "decisions.json"));
	}

	async list(): Promise<ProposalList> {
		const startedAt = this.now();
		const read: SourceList | null = await this.source.list().catch(() => null);
		if (read?.kind === "forbidden") {
			await this.clear();
			return this.view({ reachable: true, allowed: false });
		}
		if (read) {
			await this.cards.saveList(read, startedAt);
			const confirmed = new Set(
				read.proposals.map((proposal) => proposal.decisionCommandId),
			);
			const settled = (await this.outbox.all())
				.map((entry) => entry.command.commandId)
				.filter((commandId) => confirmed.has(commandId));
			if (settled.length > 0) await this.outbox.settle(settled);
		}
		return this.view({ reachable: read !== null, allowed: true });
	}

	private async view(
		source: Pick<ProposalList, "reachable" | "allowed">,
	): Promise<ProposalList> {
		const pending = await this.outbox.all();
		const { cards, readAt, lastRoundAt, dropped } = await this.cards.read();
		const today = localDate(this.now());
		return {
			...source,
			accountId: this.source.accountId,
			readAt,
			lastRoundAt,
			dropped,
			choicesLost: await this.outbox.hasBrokenCopy(),
			proposals: cards.map(({ proposal }) => {
				const waiting = pending.find(
					(entry) => entry.command.proposalId === proposal.proposalId,
				);
				return {
					proposal,
					state: proposalState(proposal, today),
					pending: waiting ? waitingChoice(waiting) : null,
				};
			}),
		};
	}

	private async card(proposalId: string): Promise<Proposal | null> {
		const { cards } = await this.cards.read();
		return (
			cards.find((card) => card.proposal.proposalId === proposalId)?.proposal ??
			null
		);
	}

	/** Why a new choice is not stored; null when it may be. */
	private refusal(
		command: DecisionCommand,
		proposal: Proposal | null,
	): DecideResult | null {
		if (!proposal) return { kind: "unknown_proposal" };
		if (proposal.decisionCommandId === command.commandId) {
			return { kind: "confirmed", proposal };
		}
		if (!proposal.canDecide) return { kind: "forbidden", proposal };
		if (proposal.generation !== command.generation) {
			return { kind: "stale_generation" };
		}
		if (proposal.revision !== command.expectedRevision) {
			return { kind: "stale_revision", proposal };
		}
		const today = localDate(this.now());
		if (!mayDecide(proposalState(proposal, today), command.decision)) {
			return { kind: "already_decided", proposal };
		}
		if (command.revisitAt && command.revisitAt <= today) {
			return { kind: "date_passed" };
		}
		return null;
	}

	/** With `send: false` the choice waits here, so that the user can still undo it. */
	async decide(
		command: DecisionCommand,
		{ send = true }: { send?: boolean } = {},
	): Promise<DecideResult> {
		const proposal = await this.card(command.proposalId);
		let sameWaiting: PendingDecision | null = null;
		const admitted = await this.outbox.admit<DecideResult | null>(
			command,
			{
				now: this.now(),
				heldUntil: send ? null : this.now() + CHOICE_HOLD_MS,
			},
			(waiting) => {
				if (waiting && isSameChoice(waiting.command, command)) {
					sameWaiting = waiting;
					return { store: false, result: null };
				}
				if (waiting && !mayChange(waiting)) {
					return {
						store: false,
						result: {
							kind: "other_choice_waits",
							pending: waitingChoice(waiting),
						},
					};
				}
				const refused = this.refusal(command, proposal);
				return refused ? { store: false, result: refused } : { store: true };
			},
		);
		if ("refused" in admitted && admitted.refused) return admitted.refused;
		const waiting =
			"stored" in admitted
				? admitted.stored
				: (sameWaiting as PendingDecision | null);
		if (!waiting) return { kind: "unknown_proposal" };
		if (!send) {
			return { kind: "pending", why: "held", pending: waitingChoice(waiting) };
		}
		return this.send(waiting.command);
	}

	private async send(command: DecisionCommand): Promise<DecideResult> {
		const attempt = await this.outbox.startAttempt(command.commandId);
		if (!attempt) return this.settledMeanwhile(command);
		let answer: SourceAnswer;
		try {
			answer = await this.source.decide(attempt.command);
			if (
				"proposal" in answer &&
				answer.proposal.proposalId !== command.proposalId
			) {
				throw new Error("The answer is about another proposal");
			}
		} catch (error) {
			const notSent = error instanceof DecisionNotSentError;
			const pending = await this.outbox.endAttempt(
				command.commandId,
				attempt.attemptId,
				!notSent,
			);
			if (!pending) return this.settledMeanwhile(command);
			return {
				kind: "pending",
				why: notSent ? "not_sent" : "no_answer",
				pending: waitingChoice(pending),
			};
		}
		return this.settle(command, answer);
	}

	/** A second click or the list settled this choice while this call waited. */
	private async settledMeanwhile(
		command: DecisionCommand,
	): Promise<DecideResult> {
		const proposal = await this.card(command.proposalId);
		if (!proposal) return { kind: "gone" };
		return {
			kind:
				proposal.decisionCommandId === command.commandId
					? "confirmed"
					: "already_decided",
			proposal,
		};
	}

	/** The card first and the waiting choice last: a crash in between repeats, never loses. */
	private async settle(
		command: DecisionCommand,
		answer: SourceAnswer,
	): Promise<DecideResult> {
		if ("proposal" in answer) {
			await this.cards.saveAnswer(answer.proposal, this.now());
		} else if (answer.kind === "gone") {
			await this.cards.remove(command.proposalId);
		}
		await this.outbox.settle([command.commandId]);
		if (answer.kind !== "forbidden") return answer;

		const { proposals } = await this.list();
		const readable = proposals.find(
			(listed) => listed.proposal.proposalId === command.proposalId,
		);
		return {
			kind: "forbidden",
			proposal: readable ? { ...readable.proposal, canDecide: false } : null,
		};
	}

	/** Offers every choice whose hold is over, each with its own command id. */
	async retryPending(): Promise<
		{ proposalId: string; result: DecideResult }[]
	> {
		const results: { proposalId: string; result: DecideResult }[] = [];
		for (const { command, heldUntil } of await this.outbox.all()) {
			if (heldUntil !== null && heldUntil > this.now()) continue;
			results.push({
				proposalId: command.proposalId,
				result: await this.send(command),
			});
		}
		return results;
	}

	/** When `retryPending` has something to do again; null when nothing waits. */
	async nextAttemptAt(retryMs: number): Promise<number | null> {
		const now = this.now();
		const times = (await this.outbox.all()).map(({ heldUntil }) =>
			heldUntil !== null && heldUntil > now ? heldUntil : now + retryMs,
		);
		return times.length > 0 ? Math.min(...times) : null;
	}

	withdrawPending(proposalId: string): Promise<boolean> {
		return this.outbox.withdraw(proposalId);
	}

	acknowledgeLostChoices(): Promise<void> {
		return this.outbox.acknowledgeBrokenCopies();
	}

	/** On sign-out, another account or withdrawn access. */
	async clear(): Promise<void> {
		await this.cards.clear();
		await this.outbox.clear();
	}
}
