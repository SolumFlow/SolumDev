import { Trans } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { useEffect, useState } from "react";
import type { WaitingChoice } from "../../hooks/useProposals";

function secondsLeft(heldUntil: number | null): number {
	return heldUntil === null
		? 0
		: Math.max(0, Math.ceil((heldUntil - Date.now()) / 1000));
}

/** Takes a choice back for as long as it certainly did not leave this computer. */
export function UndoChoiceButton({
	choice,
	onUndo,
}: {
	choice: WaitingChoice;
	onUndo: () => void;
}) {
	const { heldUntil } = choice;
	const [left, setLeft] = useState(() => secondsLeft(heldUntil));
	useEffect(() => {
		setLeft(secondsLeft(heldUntil));
		const timer = setInterval(() => {
			const next = secondsLeft(heldUntil);
			setLeft(next);
			if (next === 0) clearInterval(timer);
		}, 1000);
		return () => clearInterval(timer);
	}, [heldUntil]);
	if (!choice.mayChange) return null;
	return (
		<Button
			size="xs"
			variant="ghost"
			className="tabular-nums text-muted-foreground"
			onClick={onUndo}
		>
			{left > 0 ? <Trans>Undo ({left})</Trans> : <Trans>Undo</Trans>}
		</Button>
	);
}
