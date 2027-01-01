import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { Button } from "@superset/ui/button";
import { toast } from "@superset/ui/sonner";
import { type ReactNode, useState } from "react";

interface WithdrawControlProps {
	/** What the user has to know before the question goes. */
	warning: ReactNode;
	onWithdraw: () => Promise<void>;
}

/** "No longer needed", which asks once more before it withdraws a question. */
export function WithdrawControl({ warning, onWithdraw }: WithdrawControlProps) {
	const { t } = useLingui();
	const [confirming, setConfirming] = useState(false);
	const [busy, setBusy] = useState(false);
	const withdraw = async () => {
		setBusy(true);
		try {
			await onWithdraw();
			toast.success(t({ message: "Questions withdrawn" }));
		} catch (error) {
			toast.error(errorMessage(error));
			setBusy(false);
			setConfirming(false);
		}
	};
	if (!confirming) {
		return (
			<Button
				size="xs"
				variant="ghost"
				className="text-muted-foreground"
				onClick={() => setConfirming(true)}
			>
				<Trans>No longer needed</Trans>
			</Button>
		);
	}
	return (
		<span className="flex flex-wrap items-center gap-2 text-xs">
			<span>{warning}</span>
			<Button
				size="xs"
				variant="outline"
				disabled={busy}
				onClick={() => setConfirming(false)}
			>
				<Trans>Keep</Trans>
			</Button>
			<Button
				size="xs"
				variant="destructive"
				disabled={busy}
				onClick={() => void withdraw()}
			>
				<Trans>Withdraw</Trans>
			</Button>
		</span>
	);
}
