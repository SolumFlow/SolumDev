import { useLingui } from "@lingui/react/macro";
import { formatElapsed } from "@superset/i18n/format";
import { useCallback } from "react";
import { checkTiming } from "../../utils/checkTiming";
import type { SessionCheck } from "../../utils/deriveSessionRows";

/** One line per check: "e2e · place 6 in the queue · waiting 35m", "e2e · running for 12m", "e2e failed · detail". */
export function useDescribeCheck(now: number): (check: SessionCheck) => string {
	const { t } = useLingui();
	return useCallback(
		(check) => {
			const { name, position, detail } = check;
			const timing = checkTiming(check);
			const elapsed =
				timing.kind === "unknown" ? null : formatElapsed(timing.at, now);
			const parts: (string | null)[] = [];
			if (timing.kind === "stale") {
				parts.push(
					name,
					elapsed ? t({ message: `no word for ${elapsed}` }) : null,
				);
			} else if (check.state === "queued") {
				parts.push(
					name,
					position === undefined
						? t({ message: "in the queue" })
						: t({ message: `place ${position} in the queue` }),
					elapsed ? t({ message: `waiting ${elapsed}` }) : null,
				);
			} else if (check.state === "running") {
				parts.push(
					name,
					elapsed ? t({ message: `running for ${elapsed}` }) : null,
				);
			} else if (check.state === "failed") {
				parts.push(t({ message: `${name} failed` }), detail ?? null);
			} else {
				parts.push(t({ message: `${name} passed` }));
			}
			return parts.filter(Boolean).join(" · ");
		},
		[t, now],
	);
}
