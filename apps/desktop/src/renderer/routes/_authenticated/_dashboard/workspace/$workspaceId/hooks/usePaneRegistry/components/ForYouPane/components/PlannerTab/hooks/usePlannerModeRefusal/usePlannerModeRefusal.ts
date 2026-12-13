import { useLingui } from "@lingui/react/macro";
import type { PlannerModeAnswer } from "../../../../hooks/usePlannerBoard";

/** Why the planner kept its mode, in plain words; null when it changed. */
export function usePlannerModeRefusal() {
	const { t } = useLingui();
	return (answer: PlannerModeAnswer | null): string | null => {
		switch (answer) {
			case null:
			case "changed":
			case "unchanged":
				return null;
			case "pinned-by-environment":
				return t({
					message:
						"The mode is set by an environment variable; the app cannot change it.",
				});
			case "config-unreadable":
				return t({
					message:
						"planner.json cannot be read, so the app leaves it as it is.",
				});
			case "simulation":
				return t({ message: "The simulation is set in planner.json only." });
			case "unsupported":
				return t({
					message:
						"This host service cannot switch the mode yet. It comes with a newer host service.",
				});
			case "no-planner":
			case "failed":
				return t({ message: "The mode could not be changed. Try again." });
		}
	};
}
