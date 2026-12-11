import { useLingui } from "@lingui/react/macro";
import { useCallback } from "react";
import type { PlanCommandKind, PlanRoute } from "../../utils/planCommands";

/** Who gets a command, in a short sentence under the buttons. */
export function usePlanRouteText(): (
	route: PlanRoute,
	kind: PlanCommandKind,
) => string {
	const { t } = useLingui();
	return useCallback(
		(route, kind) => {
			switch (route.kind) {
				case "voorman":
					return t({ message: "Goes to the voorman." });
				case "session":
					return t({ message: `Goes to the session in ${route.name}.` });
				case "run":
					return kind === "clean-up"
						? t({
								message: `Starts a session in ${route.name} that cleans up.`,
							})
						: t({ message: `Starts a session in ${route.name}.` });
				case "create":
					return t({
						message: `Makes workspace ${route.name} and starts a session there.`,
					});
				case "queue-file":
					return t({
						message:
							"Puts it in the voorman's queue; he takes it on his next round.",
					});
			}
		},
		[t],
	);
}
