import type { ModelPhase } from "../../../../utils/buildForYouModel";
import { type PhaseTone, phaseTone } from "../../../../utils/phaseTone";

export type NowTone = Exclude<PhaseTone, "done" | "quiet">;

export interface PlanNowPhase {
	n: number;
	tone: NowTone;
}

const URGENCY: readonly NowTone[] = [
	"you",
	"failed",
	"working",
	"check",
	"merge",
	"idle",
];

/** The phase that needs the eye first: yours, then a red one, then a working one; an idle session comes last. Quiet phases give none. */
export function planNowPhase(
	phases: ReadonlyArray<ModelPhase>,
): PlanNowPhase | null {
	let best: PlanNowPhase | null = null;
	for (const phase of phases) {
		const tone = phaseTone(phase);
		if (tone === "done" || tone === "quiet") continue;
		if (
			!best ||
			URGENCY.indexOf(tone) < URGENCY.indexOf(best.tone) ||
			(tone === best.tone && phase.n < best.n)
		) {
			best = { n: phase.n, tone };
		}
	}
	return best;
}
