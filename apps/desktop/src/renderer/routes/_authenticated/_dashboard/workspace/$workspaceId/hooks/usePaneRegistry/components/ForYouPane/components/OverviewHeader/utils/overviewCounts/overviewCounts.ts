import type { SessionRow } from "../../../../../SessionsPane/utils/deriveSessionRows";
import type { PullRequestStatus } from "../../../../utils/phaseStatus";

export interface OverviewCounts {
	mockUps: number;
	actions: number;
	working: number;
	running: number;
	queued: number;
	red: number;
}

interface CountedPlan {
	pullRequests: ReadonlyArray<
		Pick<PullRequestStatus, "number" | "repo" | "checks">
	>;
}

/** The numbers under the title; every one comes from the model and the session rows. */
export function overviewCounts(
	model: {
		mockUps: ReadonlyArray<unknown>;
		actions: ReadonlyArray<unknown>;
		plans: ReadonlyArray<CountedPlan>;
	},
	rows: ReadonlyArray<Pick<SessionRow, "agentStatus" | "activity">>,
): OverviewCounts {
	const seen = new Set<string>();
	let running = 0;
	let queued = 0;
	let red = 0;
	for (const plan of model.plans) {
		for (const pr of plan.pullRequests) {
			const key = `${pr.repo ?? ""}#${pr.number}`;
			if (seen.has(key)) continue;
			seen.add(key);
			if (pr.checks === "running") running++;
			else if (pr.checks === "queued") queued++;
			else if (pr.checks === "failed") red++;
		}
	}
	return {
		mockUps: model.mockUps.length,
		actions: model.actions.length,
		working: rows.filter(
			(row) =>
				row.agentStatus === "working" &&
				!(row.activity && !row.activity.unreadable && row.activity.isVoorman),
		).length,
		running,
		queued,
		red,
	};
}
