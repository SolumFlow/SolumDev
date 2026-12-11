import type { Action } from "./actions-file";

/** The one message the asking terminal gets when the user closes an action. */
export function formatActionReply(
	action: Pick<Action, "title" | "status" | "note" | "secretRef">,
): string {
	const lines = [
		action.status === "done"
			? `The user did the action "${action.title}" (via Paradev).`
			: `The user withdrew the action "${action.title}" (via Paradev).`,
	];
	if (action.note) lines.push(`Note: ${action.note}`);
	if (action.secretRef) lines.push(`The secret is in ${action.secretRef}`);
	return lines.join("\n");
}
