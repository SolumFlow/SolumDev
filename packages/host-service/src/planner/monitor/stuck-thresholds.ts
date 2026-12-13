import type { PlannerConfig } from "../config/planner-config";

export interface StuckThresholds {
	noRunnerMs: number;
	serverQueueMs: number;
	noProgressMs: number;
}

export const DEFAULT_STUCK_THRESHOLDS: StuckThresholds = {
	noRunnerMs: 20 * 60_000,
	serverQueueMs: 45 * 60_000,
	noProgressMs: 15 * 60_000,
};

export const thresholdsFrom = (
	config: Pick<PlannerConfig, "monitor">,
): StuckThresholds => ({
	...config.monitor,
});
