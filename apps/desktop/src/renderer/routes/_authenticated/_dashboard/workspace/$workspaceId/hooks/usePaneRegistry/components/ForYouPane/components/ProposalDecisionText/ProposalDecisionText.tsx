import { useLingui } from "@lingui/react/macro";
import { formatDate } from "@superset/i18n/format";
import type { ProposalChoice } from "../../hooks/useProposals";

interface ProposalDecisionTextProps {
	decision: ProposalChoice["decision"];
	answer?: string | null;
	reason?: string | null;
	revisitAt?: string | null;
	revisitWhen?: string | null;
}

/** A choice in words, with what it leads to. */
export function ProposalDecisionText({
	decision,
	answer,
	reason,
	revisitAt,
	revisitWhen,
}: ProposalDecisionTextProps) {
	const { t } = useLingui();
	switch (decision) {
		case "plan":
			return t({ message: "Plan requested, nothing is built yet" });
		case "decline":
			return reason
				? t({ message: `Declined: ${reason}` })
				: t({ message: "Declined", context: "a proposal" });
		case "discuss":
			return answer
				? t({ message: `Your answer: ${answer}` })
				: t({ message: "In discussion" });
		case "later": {
			if (!revisitAt) {
				const condition = revisitWhen ?? "";
				return t({ message: `Comes back when: ${condition}` });
			}
			const date = formatDate(new Date(`${revisitAt}T12:00`), {
				day: "numeric",
				month: "long",
				year: "numeric",
			});
			return t({ message: `Comes back on ${date}` });
		}
	}
}
