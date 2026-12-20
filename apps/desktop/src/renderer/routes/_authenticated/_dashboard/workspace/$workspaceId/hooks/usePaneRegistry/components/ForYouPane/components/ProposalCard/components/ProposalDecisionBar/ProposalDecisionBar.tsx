import { useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import type { ProposalChoice } from "../../../../hooks/useProposals";

export type DecisionButton = ProposalChoice["decision"];

export function decisionButtonId(
	cardId: string,
	decision: DecisionButton,
): string {
	return `${cardId}-${decision}`;
}

interface ProposalDecisionBarProps {
	cardId: string;
	/** In the order of the keys 1 to 4. */
	decisions: readonly DecisionButton[];
	onPick: (decision: DecisionButton) => void;
}

/** What the user can do with a proposal, each with the key that does the same. */
export function ProposalDecisionBar({
	cardId,
	decisions,
	onPick,
}: ProposalDecisionBarProps) {
	const { t } = useLingui();
	const labels: Record<DecisionButton, string> = {
		plan: t({ message: "Work out a plan" }),
		later: t({ message: "Later", context: "put a proposal aside" }),
		decline: t({ message: "Decline", context: "a proposal" }),
		discuss: t({ message: "Discuss" }),
	};
	return (
		<div className="grid grid-cols-2 gap-2 @[420px]:flex @[420px]:flex-wrap">
			{decisions.map((decision, index) => (
				<Button
					key={decision}
					id={decisionButtonId(cardId, decision)}
					size="sm"
					variant={decision === "plan" ? "default" : "outline"}
					className="min-h-11 first:col-span-2 last:even:col-span-2 @[420px]:min-h-0"
					aria-keyshortcuts={String(index + 1)}
					onClick={() => onPick(decision)}
				>
					<span
						aria-hidden
						className="inline-grid size-[17px] place-items-center rounded border border-current text-[10.5px] tabular-nums opacity-55"
					>
						{index + 1}
					</span>
					{labels[decision]}
				</Button>
			))}
		</div>
	);
}
