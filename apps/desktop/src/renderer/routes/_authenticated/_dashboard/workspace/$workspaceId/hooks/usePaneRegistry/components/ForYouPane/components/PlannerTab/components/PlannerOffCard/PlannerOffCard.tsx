import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { useState } from "react";
import type { PlannerModeAnswer } from "../../../../hooks/usePlannerBoard";
import { ForYouCard } from "../../../ForYouCard";
import { usePlannerModeRefusal } from "../../hooks/usePlannerModeRefusal";

interface PlannerOffCardProps {
	onTurnOn: () => Promise<PlannerModeAnswer>;
}

/** What the planner would do, and the one button that turns it on without it starting anything. */
export function PlannerOffCard({ onTurnOn }: PlannerOffCardProps) {
	const { t } = useLingui();
	const [busy, setBusy] = useState(false);
	const [answer, setAnswer] = useState<PlannerModeAnswer | null>(null);
	const refusal = usePlannerModeRefusal()(answer);
	return (
		<ForYouCard title={t({ message: "The planner is off" })} lead="mute">
			<div className="flex flex-col gap-2.5 px-4 py-3.5">
				<p className="m-0 max-w-[72ch]">
					<Trans>
						It then sets no order and explains nothing. The rest of this screen
						works as usual; what starts is up to the voorman or you.
					</Trans>
				</p>
				<p className="m-0 max-w-[72ch] text-muted-foreground">
					<Trans>
						In the mode “watches” it sets the order and says why, but starts
						nothing itself.
					</Trans>
				</p>
				<div className="flex flex-wrap items-center gap-3 pt-1">
					<Button
						size="sm"
						disabled={busy}
						onClick={async () => {
							setBusy(true);
							setAnswer(null);
							setAnswer(await onTurnOn());
							setBusy(false);
						}}
					>
						<Trans>Turn on: watches</Trans>
					</Button>
					{refusal && (
						<span
							role="alert"
							className="min-w-0 text-red-700 dark:text-red-400"
						>
							{refusal}
						</span>
					)}
				</div>
			</div>
		</ForYouCard>
	);
}
