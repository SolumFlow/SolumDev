import { Trans, useLingui } from "@lingui/react/macro";
import { formatRelativeTime } from "@superset/i18n/format";
import { Button } from "@superset/ui/button";
import { type ReactNode, useState } from "react";
import { SessionTabChip } from "../../../../../SessionsPane/components/SessionTabChip";
import type { PullRequestActions } from "../../../../providers/PullRequestActionsProvider";
import type { PullRequestStatus } from "../../../../utils/phaseStatus";
import type { RepairState } from "../../../../utils/repairState";

interface RepairControlsProps {
	pr: PullRequestStatus;
	state: RepairState;
	actions: PullRequestActions;
	now: number;
	/**
	 * A phase row shows the buttons and keeps the words for its details. A table
	 * row shows the one button the PR needs now, or how far the repair got.
	 */
	show?: "all" | "buttons" | "words" | "primary";
}

/** ‘Let it be repaired’ and ‘Test again’ for a red PR, and how far each one got. */
export function RepairControls({
	pr,
	state,
	actions,
	now,
	show = "all",
}: RepairControlsProps) {
	const { t } = useLingui();
	const [busy, setBusy] = useState<"repair" | "retest" | null>(null);
	const { repair, retest, retestProgress } = state;
	const run = async (which: "repair" | "retest") => {
		setBusy(which);
		if (which === "repair") await actions.repair(pr);
		else await actions.retest(pr, retest);
		setBusy(null);
	};

	const repairText: ReactNode = (() => {
		switch (repair.kind) {
			case "no-voorman":
				return t({ message: "Repair needs the voorman, and he is not there." });
			case "asked":
				return t({
					message: `Repair asked ${formatRelativeTime(repair.at, now)}; the voorman starts a session.`,
				});
			case "refused":
				return repair.answer
					? t({
							message: `The voorman did not start a repair: ${repair.answer}`,
						})
					: t({ message: "The voorman did not start a repair." });
			case "repairing":
				return <Trans>Being repaired</Trans>;
			case "repaired":
				return <Trans>Repaired, test again</Trans>;
			default:
				return null;
		}
	})();

	const retestText: ReactNode = (() => {
		switch (retestProgress.kind) {
			case "requested":
				return t({
					message: `Test asked ${formatRelativeTime(retestProgress.at, now)}; it shows in the queue soon.`,
				});
			case "asked":
				return t({
					message: `Test asked of the voorman ${formatRelativeTime(retestProgress.at, now)}.`,
				});
			case "failed":
				return retestProgress.message
					? t({ message: `The test did not start: ${retestProgress.message}` })
					: t({ message: "The test did not start." });
			case "unknown":
				return t({
					message:
						"Nobody knows if the test started. Look in Checks before you try again.",
				});
			case "refused":
				return retestProgress.answer
					? t({
							message: `The voorman did not test again: ${retestProgress.answer}`,
						})
					: t({ message: "The voorman did not test again." });
			default:
				return retest.kind === "unavailable"
					? t({
							message:
								"No route to test again: the queue cannot do it here, and the voorman is not there.",
						})
					: null;
		}
	})();

	const short = retest.kind === "queue" ? retest.commit.slice(0, 7) : "";
	const retestLabel =
		retest.kind === "queue" && retest.newHead
			? t({ message: `Test current version (${short})` })
			: t({ message: "Test again" });
	const retestWaiting =
		retestProgress.kind === "requested" || retestProgress.kind === "asked";
	/** In a table every row has a button, so none of them is the screen's main one. */
	const quiet = show === "primary";
	const repairButton = (repair.kind === "offer" ||
		repair.kind === "no-voorman") && (
		<Button
			key="repair"
			size={quiet ? "xs" : "sm"}
			variant={!quiet && state.primary === "repair" ? "default" : "outline"}
			disabled={repair.kind === "no-voorman" || busy !== null}
			onClick={() => void run("repair")}
		>
			<Trans>Let it be repaired</Trans>
		</Button>
	);
	const retestButton = repair.kind !== "repairing" &&
		retest.kind !== "unavailable" && (
			<Button
				key="retest"
				size={quiet ? "xs" : "sm"}
				variant={!quiet && state.primary === "retest" ? "default" : "outline"}
				disabled={retestWaiting || busy !== null}
				onClick={() => void run("retest")}
			>
				{retestLabel}
			</Button>
		);
	const session =
		repair.kind === "repairing" || repair.kind === "repaired"
			? repair.session
			: null;

	if (show === "primary") {
		const button =
			state.primary === "retest"
				? retestButton
				: state.primary === "repair" || repair.kind === "no-voorman"
					? repairButton
					: null;
		const words = button
			? retestProgress.kind === "idle"
				? null
				: retestText
			: (repairText ?? retestText);
		return button || words ? (
			<span className="flex flex-col items-end gap-1 text-right">
				{button}
				{words && (
					<span className="max-w-[240px] text-xs text-muted-foreground">
						{words}
					</span>
				)}
			</span>
		) : null;
	}
	if (show === "buttons") {
		return repairButton || retestButton ? (
			<span className="flex flex-wrap gap-1.5">
				{state.primary === "retest"
					? [retestButton, repairButton]
					: [repairButton, retestButton]}
			</span>
		) : null;
	}
	const words = show === "words";
	return (
		<span
			className={words ? "flex flex-col gap-1" : "mt-1 flex flex-col gap-1"}
		>
			{(repairText || session) && (
				<span className="flex flex-wrap items-center gap-1.5">
					{repairText && <span className="font-medium">{repairText}</span>}
					{session && (
						<SessionTabChip
							name={session.name}
							look={actions.lookOf(session.workspaceId, session.terminalId)}
							working={repair.kind === "repairing"}
						/>
					)}
					{repair.kind === "repairing" && session?.step && (
						<span className="text-muted-foreground">{session.step}</span>
					)}
				</span>
			)}
			{!words && (repairButton || retestButton) && (
				<span className="flex flex-wrap gap-1.5">
					{state.primary === "retest"
						? [retestButton, repairButton]
						: [repairButton, retestButton]}
				</span>
			)}
			{retestText && (
				<span className="text-muted-foreground">{retestText}</span>
			)}
		</span>
	);
}
