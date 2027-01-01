import { Trans, useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";
import type { JustAnsweredSet } from "renderer/routes/_authenticated/_dashboard/hooks/useSessionQuestions";
import { mockUpText } from "renderer/routes/_authenticated/_dashboard/utils/mockUpText";
import { WaitingRow } from "../../../WaitingRow";

interface AnsweredRowProps {
	set: JustAnsweredSet;
	chip: ReactNode;
}

/** A mock-up the user just answered in the session: what they chose, before the row goes. */
export function AnsweredRow({ set, chip }: AnsweredRowProps) {
	const { t } = useLingui();
	const answer = (set.answers ?? []).filter(Boolean).join(" · ");
	return (
		<div aria-live="polite" className="border-border border-b last:border-b-0">
			<WaitingRow
				tone="done"
				title={mockUpText(set.questions[0]?.question ?? "").title}
				preview={
					answer
						? t({ message: `Answered in the session: “${answer}”` })
						: t({ message: "Answered in the session" })
				}
				chip={chip}
				hint={
					<span>
						<Trans>just now</Trans>
					</span>
				}
				open={false}
			/>
		</div>
	);
}
