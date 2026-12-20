import { randomUUID } from "node:crypto";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import {
	readAccountFile,
	removeAccountFile,
	updateAccountFile,
} from "./account-files";
import {
	judgeCandidates,
	type KnownProposal,
	normalizeRecognitionKey,
} from "./judge-candidates";
import { safeIdSchema } from "./proposal-schema";
import { localDate } from "./proposal-transitions";
import { type ResearchReport, researchReportSchema } from "./research-report";

const KEPT_ROUNDS = 104;

const roundSchema = z.object({
	/** The same for every attempt, so that a report is found again by its name. */
	reportKey: z.string(),
	accountId: safeIdSchema,
	/** The Monday the week starts on. */
	week: z.string().date(),
	type: safeIdSchema,
	startedAt: z.number(),
	claim: z.object({
		id: z.string(),
		holder: z.string(),
		expiresAt: z.number(),
	}),
	research: z
		.object({
			/** Recorded together with the rest, so a late writer cannot swap it. */
			file: z.string(),
			sources: z.array(
				z.object({
					name: z.string(),
					read: z.boolean(),
					problem: z.string().nullable(),
				}),
			),
			/** False when no earlier decisions could be read to compare with. */
			compared: z.boolean(),
			offered: z.array(
				z.object({
					recognitionKey: z.string(),
					title: z.string(),
					earlierProposalId: z.string().nullable(),
					taskId: z.string().nullable(),
				}),
			),
			skipped: z.array(
				z.object({
					recognitionKey: z.string(),
					title: z.string(),
					skipped: z.enum([
						"already-open",
						"parked",
						"declined",
						"planned",
						"offered-before",
						"twice-in-report",
					]),
					earlierProposalId: z.string().nullable(),
				}),
			),
		})
		.nullable(),
	report: z
		.object({ id: z.string(), version: z.number(), url: z.string().nullable() })
		.nullable(),
	finishedAt: z.number().nullable(),
	usagePercent: z.number().nullable(),
});

const roundsSchema = z.object({ rounds: z.array(roundSchema) });

type StoredRound = z.infer<typeof roundSchema>;
/** Without the claim id: whoever has that may write. */
export type ResearchRound = Omit<StoredRound, "claim"> & {
	holder: string;
	expiresAt: number;
};
export type RoundStep = "research" | "report" | "task" | "finish";

export type ClaimResult =
	| {
			kind: "claimed";
			claimId: string;
			next: RoundStep;
			round: ResearchRound;
			/** What an earlier attempt already found. */
			research: ResearchReport | null;
	  }
	| { kind: "running" | "finished"; round: ResearchRound };

export type RoundWriteResult =
	| { kind: "ok"; next: RoundStep; round: ResearchRound }
	/** Someone else took the round over, or it is finished: stop. */
	| { kind: "lost" }
	| { kind: "not-yet"; next: RoundStep; round: ResearchRound }
	/** Another report or task is already recorded; go on with that one. */
	| { kind: "already-recorded"; next: RoundStep; round: ResearchRound }
	| { kind: "unknown-proposal"; next: RoundStep; round: ResearchRound };

function visible({ claim, ...round }: StoredRound): ResearchRound {
	return { ...round, holder: claim.holder, expiresAt: claim.expiresAt };
}

function nextStep(round: StoredRound): RoundStep {
	if (!round.research) return "research";
	if (!round.report) return "report";
	return round.research.offered.some(({ taskId }) => taskId === null)
		? "task"
		: "finish";
}

/** The Monday of this week, where the host is or in the given time zone. */
export function weekOf(now: number, timeZone?: string): string {
	const day = timeZone
		? new Intl.DateTimeFormat("sv-SE", { timeZone }).format(now)
		: localDate(now);
	const date = new Date(`${day}T00:00:00Z`);
	date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
	return date.toISOString().slice(0, 10);
}

/**
 * One research round per account, week and type on this machine. A round that
 * stopped halfway goes on at the first step that is missing.
 */
export class ResearchRounds {
	private readonly path: string;

	constructor(
		private readonly organizationDir: string,
		private readonly accountId: string,
		private readonly now: () => number = Date.now,
	) {
		this.path = join(organizationDir, "rounds.json");
	}

	private update<R>(
		change: (rounds: StoredRound[]) => { rounds: StoredRound[]; result: R },
	): Promise<R> {
		return updateAccountFile(
			this.path,
			roundsSchema,
			{ rounds: [] },
			(value) => {
				const { rounds, result } = change(value.rounds);
				return { value: { rounds: rounds.slice(-KEPT_ROUNDS) }, result };
			},
		);
	}

	private reportPath(file: string): string {
		return join(this.organizationDir, "rounds", file);
	}

	async claim({
		type,
		holder,
		leaseMs,
		timeZone,
	}: {
		type: string;
		holder: string;
		leaseMs: number;
		timeZone?: string;
	}): Promise<ClaimResult> {
		const now = this.now();
		const week = weekOf(now, timeZone);
		const reportKey = `${this.accountId}_${week}_${type}`;
		const claimed = await this.update<
			| { kind: "claimed"; round: StoredRound }
			| { kind: "running" | "finished"; round: StoredRound }
		>((rounds) => {
			const existing = rounds.find((round) => round.reportKey === reportKey);
			if (existing && existing.finishedAt !== null) {
				return { rounds, result: { kind: "finished", round: existing } };
			}
			const alive = existing !== undefined && existing.claim.expiresAt > now;
			if (alive && existing.claim.holder !== holder) {
				return { rounds, result: { kind: "running", round: existing } };
			}
			const claim = {
				/** New each time: of two sessions under one name only the last may write. */
				id: randomUUID(),
				holder,
				expiresAt: now + leaseMs,
			};
			const round: StoredRound = existing
				? { ...existing, claim }
				: {
						reportKey,
						accountId: this.accountId,
						week,
						type,
						startedAt: now,
						claim,
						research: null,
						report: null,
						finishedAt: null,
						usagePercent: null,
					};
			return {
				rounds: [
					...rounds.filter((other) => other.reportKey !== reportKey),
					round,
				],
				result: { kind: "claimed", round },
			};
		});
		const { round } = claimed;
		if (claimed.kind !== "claimed") {
			return { kind: claimed.kind, round: visible(round) };
		}
		const read = round.research
			? await readAccountFile(
					this.reportPath(round.research.file),
					researchReportSchema,
				)
			: null;
		const research = read?.kind === "ok" ? read.value : null;
		return {
			kind: "claimed",
			claimId: round.claim.id,
			next: !research && !round.report ? "research" : nextStep(round),
			round: visible(round),
			research,
		};
	}

	private write(
		claimId: string,
		change: (
			round: StoredRound,
		) => StoredRound | Exclude<RoundWriteResult["kind"], "ok" | "lost">,
	): Promise<RoundWriteResult> {
		return this.update<RoundWriteResult>((rounds) => {
			const round = rounds.find(
				(one) => one.claim.id === claimId && one.finishedAt === null,
			);
			if (!round) return { rounds, result: { kind: "lost" } };
			const changed = change(round);
			if (typeof changed === "string") {
				return {
					rounds,
					result: {
						kind: changed,
						next: nextStep(round),
						round: visible(round),
					},
				};
			}
			return {
				rounds: rounds.map((one) => (one === round ? changed : one)),
				result: {
					kind: "ok",
					next: nextStep(changed),
					round: visible(changed),
				},
			};
		});
	}

	heartbeat(claimId: string, leaseMs: number): Promise<RoundWriteResult> {
		return this.write(claimId, (round) => ({
			...round,
			claim: { ...round.claim, expiresAt: this.now() + leaseMs },
		}));
	}

	/**
	 * `known` is null when no source holds the decisions; the proposals of
	 * earlier rounds are then the only thing to compare with.
	 */
	async recordResearch(
		claimId: string,
		report: ResearchReport,
		known: readonly KnownProposal[] | null,
	): Promise<RoundWriteResult> {
		const held = await this.write(claimId, (round) =>
			round.report ? "already-recorded" : round,
		);
		if (held.kind !== "ok") return held;
		const { reportKey } = held.round;
		const file = `${reportKey}.${randomUUID()}.json`;
		await updateAccountFile(
			this.reportPath(file),
			researchReportSchema,
			report,
			() => ({ value: report, result: undefined }),
		);
		const judged = judgeCandidates(
			report.proposals,
			known ?? (await this.offeredBefore(reportKey)),
		);
		const result = await this.write(claimId, (round) =>
			round.report
				? "already-recorded"
				: {
						...round,
						research: {
							file,
							sources: report.sources.map(({ name, read, problem }) => ({
								name,
								read,
								problem: problem ?? null,
							})),
							compared: known !== null,
							offered: judged.flatMap(({ skipped, ...candidate }) =>
								skipped ? [] : [{ ...candidate, taskId: null }],
							),
							skipped: judged.flatMap(({ skipped, ...candidate }) =>
								skipped ? [{ ...candidate, skipped }] : [],
							),
						},
					},
		);
		const unused = result.kind === "ok" ? held.round.research?.file : file;
		if (unused) await removeAccountFile(this.reportPath(unused));
		return result;
	}

	private async offeredBefore(reportKey: string): Promise<KnownProposal[]> {
		const read = await readAccountFile(this.path, roundsSchema);
		if (read.kind !== "ok") return [];
		return read.value.rounds
			.filter(
				(round) =>
					round.accountId === this.accountId && round.reportKey !== reportKey,
			)
			.flatMap((round) => round.research?.offered ?? [])
			.map(({ recognitionKey, taskId }) => ({
				proposal: { proposalId: taskId ?? "", recognitionKey, decision: null },
				state: "unknown" as const,
			}));
	}

	recordReport(
		claimId: string,
		report: { id: string; version: number; url: string | null },
	): Promise<RoundWriteResult> {
		return this.write(claimId, (round) => {
			if (!round.research) return "not-yet";
			if (round.report && round.report.id !== report.id) {
				return "already-recorded";
			}
			return { ...round, report };
		});
	}

	recordTask(
		claimId: string,
		recognitionKey: string,
		taskId: string,
	): Promise<RoundWriteResult> {
		const key = normalizeRecognitionKey(recognitionKey);
		return this.write(claimId, (round) => {
			if (!round.research || !round.report) return "not-yet";
			const { offered } = round.research;
			const proposal = offered.find(
				(one) => normalizeRecognitionKey(one.recognitionKey) === key,
			);
			if (!proposal) return "unknown-proposal";
			if (proposal.taskId !== null && proposal.taskId !== taskId) {
				return "already-recorded";
			}
			return {
				...round,
				research: {
					...round.research,
					offered: offered.map((one) =>
						one === proposal ? { ...one, taskId } : one,
					),
				},
			};
		});
	}

	finish(
		claimId: string,
		usagePercent: number | null,
	): Promise<RoundWriteResult> {
		return this.write(claimId, (round) =>
			nextStep(round) === "finish"
				? { ...round, finishedAt: this.now(), usagePercent }
				: "not-yet",
		);
	}

	async clear(): Promise<void> {
		await rm(join(this.organizationDir, "rounds"), {
			recursive: true,
			force: true,
		});
		await removeAccountFile(this.path);
	}

	/** The finished rounds of this account, the newest first. */
	async finished(): Promise<ResearchRound[]> {
		const read = await readAccountFile(this.path, roundsSchema);
		if (read.kind !== "ok") return [];
		return read.value.rounds
			.filter(
				(round) =>
					round.accountId === this.accountId && round.finishedAt !== null,
			)
			.sort((a, b) => (b.finishedAt ?? 0) - (a.finishedAt ?? 0))
			.map(visible);
	}
}
