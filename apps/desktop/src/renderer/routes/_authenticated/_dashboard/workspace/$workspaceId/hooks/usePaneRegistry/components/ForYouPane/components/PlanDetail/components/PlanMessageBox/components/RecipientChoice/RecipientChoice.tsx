import { useLingui } from "@lingui/react/macro";
import { ToggleGroup, ToggleGroupItem } from "@superset/ui/toggle-group";
import {
	SessionTabChip,
	type TabLook,
} from "../../../../../../../SessionsPane/components/SessionTabChip";
import type { PlanRecipient } from "../../../../../../utils/planRecipients";
import { recipientKey } from "../../utils/recipientKey";

interface RecipientChoiceProps {
	voorman: PlanRecipient | null;
	sessions: PlanRecipient[];
	chosen: string | null;
	onChoose: (key: string) => void;
	lookOf?: (recipient: PlanRecipient) => TabLook | null;
}

/** Who gets the message: one button per living agent, the chosen one pressed. */
export function RecipientChoice({
	voorman,
	sessions,
	chosen,
	onChoose,
	lookOf,
}: RecipientChoiceProps) {
	const { t } = useLingui();
	const labelOf = (recipient: PlanRecipient) => {
		const parts = [recipient.workspaceName];
		if (recipient.terminalNumber !== null) {
			const n = recipient.terminalNumber;
			parts.push(t({ message: `terminal ${n}` }));
		}
		if (recipient.phase !== null) {
			const phase = recipient.phase;
			parts.push(t({ message: `phase ${phase}` }));
		}
		if (!recipient.confirmed) parts.push(t({ message: "names no plan" }));
		return parts.join(" · ");
	};
	const options = [
		...(voorman
			? [
					{
						key: recipientKey(voorman),
						label: t({ message: "Voorman" }),
						look: null as TabLook | null,
					},
				]
			: []),
		...sessions.map((recipient) => ({
			key: recipientKey(recipient),
			label: labelOf(recipient),
			look: lookOf?.(recipient) ?? null,
		})),
	];
	return (
		<div className="flex flex-wrap items-center gap-1.5">
			<span className="text-[11px] text-muted-foreground">
				{t({ message: "To:" })}
			</span>
			{options.length === 0 ? (
				<span className="text-[11px] text-muted-foreground">
					{t({
						message:
							"No session of this plan runs, and the voorman is not there.",
					})}
				</span>
			) : (
				<ToggleGroup
					type="single"
					value={chosen ?? ""}
					onValueChange={(value) => {
						if (value) onChoose(value);
					}}
					aria-label={t({ message: "Who gets the message" })}
					className="flex flex-wrap gap-1.5"
				>
					{options.map((option) => (
						<ToggleGroupItem
							key={option.key}
							value={option.key}
							className={
								option.look
									? "h-auto rounded-md p-0 hover:bg-transparent data-[state=on]:bg-transparent data-[state=on]:ring-2 data-[state=on]:ring-foreground"
									: "h-auto rounded-full border border-border px-2.5 py-0.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground data-[state=on]:border-primary data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
							}
						>
							{option.look ? (
								<SessionTabChip name={option.label} look={option.look} />
							) : (
								option.label
							)}
						</ToggleGroupItem>
					))}
				</ToggleGroup>
			)}
		</div>
	);
}
