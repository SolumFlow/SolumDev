import { Trans, useLingui } from "@lingui/react/macro";
import { Input } from "@superset/ui/input";
import { Label } from "@superset/ui/label";
import { useId, useState } from "react";
import type { Proposal, ProposalChoice } from "../../../../hooks/useProposals";
import { AnswerOption } from "../../../AnswerOption";
import { ProposalForm } from "../ProposalForm";

interface ProposalDiscussFormProps {
	question: Proposal["question"];
	onChoose: (choice: ProposalChoice) => void;
	onCancel: () => void;
}

/** The one open question of a proposal with its answers, and always room for own words. */
export function ProposalDiscussForm({
	question,
	onChoose,
	onCancel,
}: ProposalDiscussFormProps) {
	const { t } = useLingui();
	const id = useId();
	const [own, setOwn] = useState("");
	const [error, setError] = useState<string | null>(null);
	const answerWith = (answer: string) =>
		onChoose({ decision: "discuss", answer });
	return (
		<ProposalForm
			title={
				question?.text ?? t({ message: "What do you want to know or say?" })
			}
			submitLabel={<Trans>Send</Trans>}
			error={error}
			onSubmit={() => {
				if (own.trim()) answerWith(own.trim());
				else
					setError(
						question
							? t({ message: "Choose an answer or write your own." })
							: t({ message: "Write your message first." }),
					);
			}}
			onCancel={onCancel}
		>
			{question ? (
				<div className="flex flex-col gap-1.5">
					{question.options.map((option, index) => (
						<AnswerOption
							key={option.label}
							badge={String(index + 1)}
							label={option.label}
							description={option.meaning}
							recommended={option.label === question.recommended}
							onPick={() => answerWith(option.label)}
						/>
					))}
				</div>
			) : (
				<p className="m-0 text-[12.5px] text-muted-foreground">
					<Trans>This proposal has no open question.</Trans>
				</p>
			)}
			<div className="grid gap-1">
				<Label htmlFor={id} className="text-[12.5px]">
					{question ? (
						<Trans>Or in your own words</Trans>
					) : (
						<Trans>Your message</Trans>
					)}
				</Label>
				<Input
					id={id}
					autoFocus={!question}
					maxLength={1000}
					value={own}
					onChange={(event) => setOwn(event.target.value)}
					className="h-8 bg-card text-[13px]"
				/>
			</div>
		</ProposalForm>
	);
}
