import {
	type KnownProposal,
	normalizeRecognitionKey,
} from "./judge-candidates";
import type { ResearchRound } from "./research-rounds";

const ROUNDS_IN_FIGURES = 4;

export interface RoundSummary {
	finishedAt: number;
	sources: { name: string; read: boolean; problem: string | null }[];
	proposals: number;
	/** Ideas left out because they were offered, parked, declined or planned before. */
	skipped: number;
	usagePercent: number | null;
	/** Over the last four rounds; null when the decisions cannot be read. */
	decisions: { decided: number; workable: number; planned: number } | null;
}

/** A proposal is workable when the user did anything but decline it. */
export function summarizeRounds(
	finished: readonly ResearchRound[],
	known: readonly KnownProposal[] | null,
): RoundSummary | null {
	const latest = finished[0];
	if (!latest?.research || latest.finishedAt === null) return null;
	const offered = new Set(
		finished
			.slice(0, ROUNDS_IN_FIGURES)
			.flatMap((round) => round.research?.offered ?? [])
			.map(({ recognitionKey }) => normalizeRecognitionKey(recognitionKey)),
	);
	const decisions = (known ?? []).flatMap(({ proposal }) =>
		proposal.recognitionKey &&
		offered.has(normalizeRecognitionKey(proposal.recognitionKey)) &&
		proposal.decision &&
		proposal.decision !== "discuss"
			? [proposal.decision]
			: [],
	);
	return {
		finishedAt: latest.finishedAt,
		sources: latest.research.sources,
		proposals: latest.research.offered.length,
		skipped: latest.research.skipped.filter(
			({ skipped }) => skipped !== "twice-in-report",
		).length,
		usagePercent: latest.usagePercent,
		decisions: known && {
			decided: decisions.length,
			workable: decisions.filter((decision) => decision !== "decline").length,
			planned: decisions.filter((decision) => decision === "plan").length,
		},
	};
}
