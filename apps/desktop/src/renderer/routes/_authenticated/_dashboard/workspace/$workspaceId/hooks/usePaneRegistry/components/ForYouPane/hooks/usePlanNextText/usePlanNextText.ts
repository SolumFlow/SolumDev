import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { formatElapsed } from "@superset/i18n/format";
import { useCallback } from "react";
import { useDescribeCheck } from "../../../SessionsPane/hooks/useDescribeCheck";
import type { PlanNextStep } from "../../utils/planStatus";

/** What a plan needs now, in one short sentence. */
export function usePlanNextText(
	now: number,
): (next: PlanNextStep | null) => string | null {
	const { t } = useLingui();
	const describeCheck = useDescribeCheck(now);
	return useCallback(
		(next) => {
			if (!next) return null;
			switch (next.kind) {
				case "needs":
				case "step":
					return next.text;
				case "waiting":
					return t({
						message: plural(next.count, {
							one: "# thing for you",
							other: "# things for you",
						}),
					});
				case "check":
					return describeCheck(next.check);
				case "quiet": {
					if (next.since === null) {
						switch (next.reason) {
							case "no-workspace":
								return t({ message: "No word yet and no workspace" });
							case "no-session":
								return t({
									message: "No word yet; the workspace has no session",
								});
							case "session-quiet":
								return next.step ?? t({ message: "The session is quiet" });
						}
						return null;
					}
					const elapsed = formatElapsed(next.since, now);
					if (next.step && next.reason === "session-quiet") {
						const step = next.step;
						return t({ message: `${step} · quiet for ${elapsed}` });
					}
					switch (next.reason) {
						case "no-workspace":
							return t({ message: `No word for ${elapsed} and no workspace` });
						case "no-session":
							return t({
								message: `No word for ${elapsed}; the workspace has no session`,
							});
						case "session-quiet":
							return t({ message: `The session is quiet for ${elapsed}` });
					}
					return null;
				}
				case "clean-up": {
					const { name, mergedIntoBase } = next.workspace;
					return mergedIntoBase
						? t({ message: `${name} is in dev; clean up the workspace` })
						: t({ message: `${name} is not in dev yet` });
				}
			}
		},
		[t, now, describeCheck],
	);
}
