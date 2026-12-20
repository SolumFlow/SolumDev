import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { Input } from "@superset/ui/input";
import { Label } from "@superset/ui/label";
import { useId, useState } from "react";
import type { ProposalChoice } from "../../../../hooks/useProposals";
import { ProposalForm } from "../ProposalForm";
import { dateAfterMonths, localDate } from "./utils/dateAfterMonths";

const DAY_MS = 24 * 60 * 60 * 1000;

interface ProposalLaterFormProps {
	now: number;
	onChoose: (choice: ProposalChoice) => void;
	onCancel: () => void;
}

/** Parks a proposal until a date, or until something the user writes down has happened. */
export function ProposalLaterForm({
	now,
	onChoose,
	onCancel,
}: ProposalLaterFormProps) {
	const { t } = useLingui();
	const id = useId();
	const [date, setDate] = useState("");
	const [condition, setCondition] = useState("");
	const [error, setError] = useState<string | null>(null);
	const until = (revisitAt: string) =>
		onChoose({ decision: "later", revisitAt });

	const submit = () => {
		const revisitWhen = condition.trim();
		if (date && revisitWhen) {
			setError(t({ message: "Choose a date or an event, not both." }));
		} else if (date) {
			if (date <= localDate(new Date(now)))
				setError(t({ message: "That date has passed. Choose a later one." }));
			else until(date);
		} else if (revisitWhen) {
			onChoose({ decision: "later", revisitWhen });
		} else {
			setError(
				t({ message: "Choose a date, or write what has to happen first." }),
			);
		}
	};

	return (
		<ProposalForm
			title={t({ message: "When do you want to see this again?" })}
			submitLabel={<Trans context="put a proposal aside">Park</Trans>}
			error={error}
			onSubmit={submit}
			onCancel={onCancel}
		>
			<div className="flex flex-wrap gap-2">
				<Button
					type="button"
					size="sm"
					variant="outline"
					autoFocus
					onClick={() => until(dateAfterMonths(now, 1))}
				>
					<Trans>In a month</Trans>
				</Button>
				<Button
					type="button"
					size="sm"
					variant="outline"
					onClick={() => until(dateAfterMonths(now, 3))}
				>
					<Trans>In three months</Trans>
				</Button>
			</div>
			<div className="grid gap-1">
				<Label htmlFor={`${id}-date`} className="text-[12.5px]">
					<Trans>Or on a date</Trans>
				</Label>
				<Input
					id={`${id}-date`}
					type="date"
					min={localDate(new Date(now + DAY_MS))}
					value={date}
					onChange={(event) => setDate(event.target.value)}
					className="h-8 bg-card text-[13px] dark:[color-scheme:dark]"
				/>
			</div>
			<div className="grid gap-1">
				<Label htmlFor={`${id}-when`} className="text-[12.5px]">
					<Trans>Or as soon as this happens</Trans>
				</Label>
				<Input
					id={`${id}-when`}
					maxLength={200}
					value={condition}
					onChange={(event) => setCondition(event.target.value)}
					placeholder={t({
						message: "For example: when the new time sheet is done",
					})}
					className="h-8 bg-card text-[13px]"
				/>
			</div>
		</ProposalForm>
	);
}
