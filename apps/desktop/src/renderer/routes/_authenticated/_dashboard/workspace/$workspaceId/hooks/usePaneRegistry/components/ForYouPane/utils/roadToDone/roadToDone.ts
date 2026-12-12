import type {
	ActionInput,
	ModelPhase,
	ModelPlan,
	QuestionSetInput,
} from "../buildForYouModel";

export type RoadActor = "you" | "session" | "release" | "later" | "done";

export type RoadStep<A, Q> =
	| { kind: "action"; actor: "you"; action: A }
	| { kind: "questions"; actor: "you"; set: Q; phase: number | null }
	| { kind: "phase"; actor: "session" | "later"; phase: ModelPhase }
	| { kind: "wait"; actor: "release" | "later"; label: string }
	| { kind: "done"; actor: "done" };

const RELEASE = "release";

/**
 * The steps until the plan is done, in order: what holds a phase back comes
 * right before it, what waits for a release or another event comes last.
 */
export function roadToDone<A extends ActionInput, Q extends QuestionSetInput>(
	model: ModelPlan<A, Q>,
	sessionWorkspaceOfPhase: (n: number) => string | null = (n) =>
		model.plan.phases.find((phase) => phase.n === n)?.session?.workspaceId ??
		null,
): RoadStep<A, Q>[] {
	const steps: RoadStep<A, Q>[] = [];
	const ready = model.openActions.filter((action) => action.ready);
	const waiting = model.openActions.filter((action) => !action.ready);
	const placed = new Set<string>();
	const placedSets = new Set<string>();
	const openPhases = model.phases.filter((phase) => phase.state !== "done");
	const firstOpen = openPhases[0]?.n;

	for (const action of ready) {
		const blocks = action.blocksPhases ?? [];
		if (
			blocks.length === 0 ||
			!openPhases.some((phase) => blocks.includes(phase.n))
		) {
			steps.push({ kind: "action", actor: "you", action });
			placed.add(action.id);
		}
	}
	for (const phase of openPhases) {
		for (const action of ready) {
			if (placed.has(action.id) || !action.blocksPhases?.includes(phase.n))
				continue;
			steps.push({ kind: "action", actor: "you", action });
			placed.add(action.id);
		}
		for (const set of model.questionSets) {
			if (placedSets.has(set.id)) continue;
			const asks = set.reported
				? set.reported.phase === phase.n
				: sessionWorkspaceOfPhase(phase.n) === set.workspaceId;
			if (!asks) continue;
			steps.push({ kind: "questions", actor: "you", set, phase: phase.n });
			placedSets.add(set.id);
		}
		steps.push({
			kind: "phase",
			actor:
				phase.state === "running" || phase.sessionName ? "session" : "later",
			phase,
		});
	}
	for (const set of model.questionSets) {
		if (!placedSets.has(set.id)) {
			steps.splice(firstOpen === undefined ? steps.length : 0, 0, {
				kind: "questions",
				actor: "you",
				set,
				phase: null,
			});
		}
	}
	const waits = [
		...new Set(waiting.map((action) => action.waitsFor ?? RELEASE)),
	];
	for (const label of waits) {
		steps.push({
			kind: "wait",
			actor: label === RELEASE ? "release" : "later",
			label,
		});
		for (const action of waiting) {
			if ((action.waitsFor ?? RELEASE) === label)
				steps.push({ kind: "action", actor: "you", action });
		}
	}
	steps.push({ kind: "done", actor: "done" });
	return steps;
}
