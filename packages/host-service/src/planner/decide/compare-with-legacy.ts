import type { PlanningSnapshot } from "../contract/parse-planning-snapshot";
import type { PhaseDecision } from "./decide-phases";
import { type Reason, reason } from "./decision-reasons";

export interface LegacyComparison {
	projectId: string;
	legacyCandidate: string | null;
	legacyReason: string | null;
	plannerCandidate: string | null;
	agrees: boolean;
	/** The rule that made the difference, when the two differ. */
	decisiveRule: Reason | null;
}

/** The legacy candidate is a phase id, or `planId/phaseId`. */
function legacyKey(
	snapshot: PlanningSnapshot,
	candidate: string | null,
): string | null {
	if (candidate === null) return null;
	if (candidate.includes("/")) return `${snapshot.projectId}/${candidate}`;
	const plan = snapshot.plans.find((item) =>
		item.phases.some((phase) => phase.id === candidate),
	);
	return plan ? `${snapshot.projectId}/${plan.id}/${candidate}` : null;
}

export function compareWithLegacy(
	snapshot: PlanningSnapshot,
	decisions: PhaseDecision[],
	proposals: string[],
): LegacyComparison | null {
	if (!snapshot.legacy) return null;
	const mine = decisions.filter(
		(item) => item.projectId === snapshot.projectId,
	);
	const first = proposals.find((key) => mine.some((item) => item.key === key));
	const wouldBe = mine
		.filter((item) => item.wouldBe === "start" || item.wouldBe === "resume")
		.sort((a, b) => (a.order ?? 0) - (b.order ?? 0))[0]?.key;
	const plannerCandidate = first ?? wouldBe ?? null;
	const legacy = legacyKey(snapshot, snapshot.legacy.candidate);
	const agrees = legacy === plannerCandidate;
	let decisiveRule: Reason | null = null;
	if (!agrees) {
		const legacyDecision = mine.find((item) => item.key === legacy);
		if (legacyDecision && legacyDecision.decision !== "start") {
			decisiveRule = legacyDecision.reason;
		} else if (plannerCandidate) {
			const phase = plannerCandidate.split("/").at(-1) ?? null;
			decisiveRule =
				snapshot.legacy.reason === "file_conflict"
					? reason("no-file-overlap", { phase })
					: reason("all-checks-pass", { phase });
		} else {
			decisiveRule = reason("no-candidate", {});
		}
	}
	return {
		projectId: snapshot.projectId,
		legacyCandidate: legacy,
		legacyReason: snapshot.legacy.reason,
		plannerCandidate,
		agrees,
		decisiveRule,
	};
}
