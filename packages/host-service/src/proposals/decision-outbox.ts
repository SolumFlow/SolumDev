import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
	acknowledgeBrokenCopies,
	hasBrokenCopy,
	readAccountFile,
	removeAccountFile,
	updateAccountFile,
} from "./account-files";
import { type DecisionCommand, decisionCommandSchema } from "./proposal-schema";

const pendingSchema = z.object({
	command: decisionCommandSchema,
	createdAt: z.number(),
	/** Attempts without an outcome yet; one left by a crash may have arrived. */
	inFlight: z.array(z.string()),
	mayHaveArrived: z.boolean(),
	/** Until then the choice waits here, so that the user can undo it. */
	heldUntil: z.number().nullable(),
});

const outboxSchema = z.object({ pending: z.array(pendingSchema).max(500) });

export type PendingDecision = z.infer<typeof pendingSchema>;

/** Only a choice that certainly never left this machine may change. */
export function mayChange(pending: PendingDecision): boolean {
	return !pending.mayHaveArrived && pending.inFlight.length === 0;
}

/** Choices the source has not confirmed, at most one per proposal. */
export class DecisionOutbox {
	constructor(private readonly path: string) {}

	private update<R>(
		change: (pending: PendingDecision[]) => {
			pending: PendingDecision[];
			result: R;
		},
	): Promise<R> {
		return updateAccountFile(
			this.path,
			outboxSchema,
			{ pending: [] },
			(value) => {
				const changed = change(value.pending);
				return {
					value: { pending: changed.pending },
					result: changed.result,
				};
			},
		);
	}

	/** An unreadable file is set aside here, so that the notice appears at once. */
	async all(): Promise<PendingDecision[]> {
		const read = await readAccountFile(this.path, outboxSchema);
		if (read.kind === "ok") return read.value.pending;
		if (read.kind === "missing") return [];
		return this.update((pending) => ({ pending, result: pending }));
	}

	/**
	 * Adds a choice while nothing else writes. `admit` sees the choice that
	 * already waits for this proposal and says which one stays.
	 */
	admit<R>(
		command: DecisionCommand,
		times: { now: number; heldUntil: number | null },
		admit: (
			waiting: PendingDecision | null,
		) => { store: true } | { store: false; result: R },
	): Promise<{ stored: PendingDecision } | { refused: R }> {
		return this.update<{ stored: PendingDecision } | { refused: R }>(
			(pending) => {
				const waiting =
					pending.find(
						(entry) => entry.command.proposalId === command.proposalId,
					) ?? null;
				const verdict = admit(waiting);
				if (!verdict.store) {
					return { pending, result: { refused: verdict.result } };
				}
				const stored: PendingDecision = {
					command,
					createdAt: times.now,
					heldUntil: times.heldUntil,
					inFlight: [],
					mayHaveArrived: false,
				};
				return {
					pending: [...pending.filter((entry) => entry !== waiting), stored],
					result: { stored },
				};
			},
		);
	}

	/** Written before the source is called. Null when the choice is already settled. */
	startAttempt(
		commandId: string,
	): Promise<{ attemptId: string; command: DecisionCommand } | null> {
		const attemptId = randomUUID();
		return this.update((pending) => {
			const entry = pending.find((one) => one.command.commandId === commandId);
			if (!entry) return { pending, result: null };
			return {
				pending: pending.map((one) =>
					one === entry
						? { ...one, inFlight: [...one.inFlight, attemptId] }
						: one,
				),
				result: { attemptId, command: entry.command },
			};
		});
	}

	endAttempt(
		commandId: string,
		attemptId: string,
		mayHaveArrived: boolean,
	): Promise<PendingDecision | null> {
		return this.update((pending) => {
			const entry = pending.find((one) => one.command.commandId === commandId);
			if (!entry) return { pending, result: null };
			const next: PendingDecision = {
				...entry,
				inFlight: entry.inFlight.filter((id) => id !== attemptId),
				mayHaveArrived: entry.mayHaveArrived || mayHaveArrived,
			};
			return {
				pending: pending.map((one) => (one === entry ? next : one)),
				result: next,
			};
		});
	}

	settle(commandIds: readonly string[]): Promise<void> {
		return this.update((pending) => ({
			pending: pending.filter(
				(entry) => !commandIds.includes(entry.command.commandId),
			),
			result: undefined,
		}));
	}

	/** False when the choice may already have arrived, or is not there. */
	withdraw(proposalId: string): Promise<boolean> {
		return this.update((pending) => {
			const entry = pending.find(
				(one) => one.command.proposalId === proposalId,
			);
			if (!entry || !mayChange(entry)) return { pending, result: false };
			return { pending: pending.filter((one) => one !== entry), result: true };
		});
	}

	hasBrokenCopy(): Promise<boolean> {
		return hasBrokenCopy(this.path);
	}

	acknowledgeBrokenCopies(): Promise<void> {
		return acknowledgeBrokenCopies(this.path);
	}

	clear(): Promise<void> {
		return removeAccountFile(this.path);
	}
}
