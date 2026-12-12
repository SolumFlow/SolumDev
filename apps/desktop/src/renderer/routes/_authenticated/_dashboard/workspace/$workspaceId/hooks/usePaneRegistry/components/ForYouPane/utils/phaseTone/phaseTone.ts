import type { ModelPhase } from "../buildForYouModel";

/** One colour per phase: orange is your task, yellow only a confirmed working agent. */
export type PhaseTone =
	| "done"
	| "you"
	| "failed"
	| "working"
	| "check"
	| "merge"
	| "quiet";

export function phaseTone(phase: ModelPhase, working: boolean): PhaseTone {
	const { status } = phase;
	if (status.progress === "done" || status.progress === "cancelled")
		return "done";
	const prs = status.signals.flatMap((signal) =>
		signal.kind === "pull-request" ? [signal.pr] : [],
	);
	if (phase.state === "you" || status.next.owner === "you") return "you";
	if (
		prs.some((pr) => pr.checks === "failed" || pr.stage === "changes-requested")
	)
		return "failed";
	if (working) return "working";
	if (
		prs.some((pr) => ["running", "queued", "outstanding"].includes(pr.checks))
	)
		return "check";
	if (status.progress === "ready-to-merge") return "merge";
	return "quiet";
}
