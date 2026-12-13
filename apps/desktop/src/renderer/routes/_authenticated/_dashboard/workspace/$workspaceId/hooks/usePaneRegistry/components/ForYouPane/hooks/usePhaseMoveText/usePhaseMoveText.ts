import { useLingui } from "@lingui/react/macro";
import type { PhaseMoveKind } from "../../utils/phaseMove";

/** The words for what a phase does now, the same in the map and the rows. */
export function usePhaseMoveText(): Record<PhaseMoveKind, string> {
	const { t } = useLingui();
	return {
		you: t({ message: "Waiting on you" }),
		failed: t({ message: "Check failed" }),
		repaired: t({ message: "Repaired, test again" }),
		repairing: t({ message: "Being repaired" }),
		working: t({ message: "Working now" }),
		"check-running": t({ message: "Check running" }),
		"check-queued": t({ message: "In the queue", context: "phase" }),
		"ready-to-merge": t({ message: "Ready to merge" }),
		"waits-for-merge": t({ message: "Waits for merge" }),
		"unchecked-pr": t({ message: "PR without check" }),
		"in-dev": t({ message: "In dev, acceptance open" }),
		quiet: t({ message: "Quiet", context: "phase" }),
		"not-started": t({ message: "Not started" }),
		done: t({ message: "Done" }),
	};
}
