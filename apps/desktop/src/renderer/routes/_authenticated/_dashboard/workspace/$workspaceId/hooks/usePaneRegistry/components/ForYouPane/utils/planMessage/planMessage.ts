import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type {
	ActionInput,
	ModelPlan,
	QuestionSetInput,
} from "../buildForYouModel";
import { firstOpenPhase } from "../planCommands";
import type { PlanStatus } from "../planStatus";

/** Ready sentences for a message about the plan, fitting how it stands. */
export function planMessageSuggestions(
	model: Pick<ModelPlan<ActionInput, QuestionSetInput>, "phases">,
	status: Pick<PlanStatus, "kind" | "rows">,
): MessageDescriptor[] {
	const suggestions: MessageDescriptor[] = [];
	const open = model.phases.filter((phase) => phase.state !== "done");
	const phase = firstOpenPhase(model);
	if (phase) {
		const { n } = phase;
		suggestions.push(msg({ message: `Continue with phase ${n}` }));
	}
	const checking = status.rows.some((row) =>
		(Array.isArray(row.checks) ? row.checks : []).some(
			(check) =>
				check.state === "queued" || (check.state === "running" && !check.stale),
		),
	);
	if (status.kind === "check" || checking) {
		suggestions.push(
			msg({
				message:
					"Put the phases that do not wait on the check to work in parallel now",
			}),
		);
	}
	const last = model.phases.at(-1);
	if (open.length === 1 && last && open[0] === last) {
		suggestions.push(msg({ message: "Finish the wrap-up" }));
	}
	suggestions.push(msg({ message: "What holds this plan back?" }));
	return suggestions;
}

/** The user's own words, with the plan named in front so the voorman knows which one. */
export function planMessageFromTim(
	plan: { title: string; key: string },
	text: string,
): MessageDescriptor {
	const { title, key } = plan;
	const words = text.trim();
	return msg({ message: `From Tim, about plan ${title} (${key}): ${words}` });
}
