import { Trans, useLingui } from "@lingui/react/macro";
import { Input } from "@superset/ui/input";
import { Label } from "@superset/ui/label";
import { useId, useState } from "react";
import type { ProposalChoice } from "../../../../hooks/useProposals";
import { ProposalForm } from "../ProposalForm";

interface ProposalDeclineFormProps {
	onChoose: (choice: ProposalChoice) => void;
	onCancel: () => void;
}

/** Declines a proposal for good, with a reason when the user has one. */
export function ProposalDeclineForm({
	onChoose,
	onCancel,
}: ProposalDeclineFormProps) {
	const { t } = useLingui();
	const id = useId();
	const [reason, setReason] = useState("");
	return (
		<ProposalForm
			title={t({ message: "Decline this proposal?" })}
			submitLabel={<Trans context="a proposal">Decline</Trans>}
			destructive
			onSubmit={() =>
				onChoose({
					decision: "decline",
					...(reason.trim() ? { reason: reason.trim() } : {}),
				})
			}
			onCancel={onCancel}
		>
			<p className="m-0 text-[12.5px] text-muted-foreground [text-wrap:pretty]">
				<Trans>
					It does not come back, not under another title either. Only when there
					is really new evidence, or when you open it again yourself.
				</Trans>
			</p>
			<div className="grid gap-1">
				<Label htmlFor={id} className="text-[12.5px]">
					<Trans>Reason (may stay empty)</Trans>
				</Label>
				<Input
					id={id}
					autoFocus
					maxLength={300}
					value={reason}
					onChange={(event) => setReason(event.target.value)}
					className="h-8 bg-card text-[13px]"
				/>
			</div>
		</ProposalForm>
	);
}
