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
				case "none":
					switch (route.reason) {
						case "no-session":
							return t({
								message:
									"No session works on this plan and the voorman is not there. Start one first.",
							});
						case "several-sessions":
							return t({
								message:
									"Several sessions work on this plan. Write to one of them below.",
							});
						case "no-workspace":
							return t({
								message:
									"No workspace of its own is left, and the voorman is not there.",
							});
						case "agents-unknown":
							return t({
								message:
									"The host has not said yet which sessions run. Wait a moment.",
							});
						case "session-runs":
							return t({
								message: `A session already runs in ${route.workspaceName}. Look there first, so two sessions do not do the same work.`,
							});
					}
			}
		},
		[t],
	);
}
