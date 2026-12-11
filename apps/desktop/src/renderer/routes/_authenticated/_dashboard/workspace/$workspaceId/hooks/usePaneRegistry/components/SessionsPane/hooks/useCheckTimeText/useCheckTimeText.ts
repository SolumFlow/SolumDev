import { useLingui } from "@lingui/react/macro";
import { formatElapsed, formatRelativeTime } from "@superset/i18n/format";
import { useCallback } from "react";
import { checkTiming } from "../../utils/checkTiming";
import type { SessionCheck } from "../../utils/deriveSessionRows";

/** "queued for 1h", "running for 12m", "no word for 6h" or "6 hours ago". */
export function useCheckTimeText(now: number): (check: SessionCheck) => string {
	const { t } = useLingui();
	return useCallback(
		(check) => {
			const timing = checkTiming(check);
			if (timing.kind === "unknown") return "";
			const elapsed = formatElapsed(timing.at, now);
			switch (timing.kind) {
				case "queued":
					return t({ message: `queued for ${elapsed}` });
				case "running":
					return t({ message: `running for ${elapsed}` });
				case "stale":
					return t({ message: `no word for ${elapsed}` });
				case "finished":
					return formatRelativeTime(timing.at, now);
			}
		},
		[t, now],
	);
}
