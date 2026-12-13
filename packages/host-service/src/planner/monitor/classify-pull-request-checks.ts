import type { SnapshotPullRequest } from "../contract/planning-snapshot-schema";
import type { StuckThresholds } from "./stuck-thresholds";

/**
 * What a pull request's checks are doing. Waiting for GitHub, waiting in the server queue,
 * running and failed each have their own signal and their own limit.
 */
export const CHECK_VERDICTS = [
	"waiting-github",
	"waiting-server-queue",
	"running",
	"failed",
	"passed",
	"cancelled",
	"stuck-no-runner",
	"stuck-in-queue",
	"stuck-no-progress",
] as const;
export type CheckVerdict = (typeof CHECK_VERDICTS)[number];

export interface ClassifiedCheck {
	verdict: CheckVerdict;
	/** When the verdict began: the state change, or the last proof of progress. */
	since: number | null;
	waitedMs: number | null;
	limitMs: number | null;
}

const time = (iso: string | null | undefined): number | null => {
	if (!iso) return null;
	const at = Date.parse(iso);
	return Number.isFinite(at) ? at : null;
};

export function classifyPullRequestCheck(
	pr: Pick<
		SnapshotPullRequest,
		"state" | "stateSince" | "lastProgressAt" | "processActive"
	>,
	thresholds: StuckThresholds,
	now: number,
): ClassifiedCheck {
	const since = time(pr.stateSince);
	const waited = since === null ? null : Math.max(0, now - since);
	switch (pr.state) {
		case "waiting-github":
			return waited !== null && waited > thresholds.noRunnerMs
				? {
						verdict: "stuck-no-runner",
						since,
						waitedMs: waited,
						limitMs: thresholds.noRunnerMs,
					}
				: {
						verdict: "waiting-github",
						since,
						waitedMs: waited,
						limitMs: thresholds.noRunnerMs,
					};
		case "waiting-server-queue":
			return waited !== null && waited > thresholds.serverQueueMs
				? {
						verdict: "stuck-in-queue",
						since,
						waitedMs: waited,
						limitMs: thresholds.serverQueueMs,
					}
				: {
						verdict: "waiting-server-queue",
						since,
						waitedMs: waited,
						limitMs: thresholds.serverQueueMs,
					};
		case "running": {
			const progress = time(pr.lastProgressAt) ?? since;
			const quiet = progress === null ? null : Math.max(0, now - progress);
			const stuck =
				quiet !== null &&
				quiet > thresholds.noProgressMs &&
				pr.processActive !== true;
			return {
				verdict: stuck ? "stuck-no-progress" : "running",
				since: progress,
				waitedMs: quiet,
				limitMs: thresholds.noProgressMs,
			};
		}
		default:
			return { verdict: pr.state, since, waitedMs: waited, limitMs: null };
	}
}

export const isStuck = (verdict: CheckVerdict): boolean =>
	verdict.startsWith("stuck-");
