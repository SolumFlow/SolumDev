import type { SessionCheck } from "../deriveSessionRows";

export type CheckTiming =
	| { kind: "queued" | "running" | "stale" | "finished"; at: number }
	| { kind: "unknown" };

/** What the time of a check means: how long it waits or runs, or when it ended. */
export function checkTiming(check: SessionCheck): CheckTiming {
	const at = check.since ? Date.parse(check.since) : Number.NaN;
	if (Number.isNaN(at)) return { kind: "unknown" };
	if (check.stale) return { kind: "stale", at };
	if (check.state === "queued" || check.state === "running") {
		return { kind: check.state, at };
	}
	return { kind: "finished", at };
}
