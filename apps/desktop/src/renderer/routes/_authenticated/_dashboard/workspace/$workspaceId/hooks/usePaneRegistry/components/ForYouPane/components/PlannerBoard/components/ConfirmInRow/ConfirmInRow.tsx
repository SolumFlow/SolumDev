import { Trans } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { type ReactNode, useState } from "react";

interface ConfirmInRowProps {
	label: ReactNode;
	confirmLabel: ReactNode;
	destructive?: boolean;
	disabled?: boolean;
	onConfirm: () => void;
}

/** A second click in the same row confirms; no dialog, so the board stays in view. */
export function ConfirmInRow({
	label,
	confirmLabel,
	destructive = false,
	disabled = false,
	onConfirm,
}: ConfirmInRowProps) {
	const [asking, setAsking] = useState(false);
	if (!asking) {
		return (
			<Button
				size="xs"
				variant={destructive ? "destructive" : "outline"}
				disabled={disabled}
				onClick={() => setAsking(true)}
			>
				{label}
			</Button>
		);
	}
	return (
		<span className="inline-flex items-center gap-1.5">
			<Button
				size="xs"
				variant={destructive ? "destructive" : "default"}
				autoFocus
				onClick={() => {
					setAsking(false);
					onConfirm();
				}}
			>
				{confirmLabel}
			</Button>
			<Button size="xs" variant="ghost" onClick={() => setAsking(false)}>
				<Trans>Cancel</Trans>
			</Button>
		</span>
	);
}
