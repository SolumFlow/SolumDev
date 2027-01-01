import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { cn } from "@superset/ui/utils";
import { LuCircleAlert, LuCircleCheck, LuSend } from "react-icons/lu";
import type { QueuedAnswer } from "renderer/routes/_authenticated/_dashboard/stores/questionAnswersStore";

interface AnswerNoticeProps {
	entry: QueuedAnswer;
	sessionName: string;
	onUndo: () => void;
	onDismiss: () => void;
	onWithdraw: () => void;
	/** Sends the same answers again; absent when the questions are gone. */
	onRetry?: () => void;
}

export function AnswerNotice({
	entry,
	sessionName,
	onUndo,
	onDismiss,
	onWithdraw,
	onRetry,
}: AnswerNoticeProps) {
	const { t } = useLingui();
	if (
		entry.status === "session-gone" ||
		entry.status === "session-only" ||
		entry.status === "failed"
	) {
		const copy = () => {
			const lines = entry.answers.map((answer, index) =>
				entry.headers[index] ? `${entry.headers[index]}: ${answer}` : answer,
			);
			void navigator.clipboard.writeText(lines.join("\n"));
		};
		return (
			<div
				role="alert"
				className="flex flex-wrap items-center gap-2.5 rounded-[10px] border border-destructive/40 bg-destructive/5 px-3.5 py-2.5 text-xs"
			>
				<LuCircleAlert className="size-3.5 shrink-0 text-destructive" />
				<span className="min-w-0 flex-1">
					{entry.status === "session-gone" ? (
						<Trans>
							<b>{sessionName}</b> has stopped and no foreman runs, so the
							answers did not arrive. They are kept with the questions.
						</Trans>
					) : entry.status === "session-only" ? (
						<Trans>
							<b>{sessionName}</b> can only take this answer in its own window.
							Your answers are kept with the questions.
						</Trans>
					) : (
						t({ message: `Sending to ${sessionName} failed: ${entry.message}` })
					)}
				</span>
				{entry.status === "failed" && onRetry && (
					<Button size="xs" onClick={onRetry}>
						<Trans>Try again</Trans>
					</Button>
				)}
				<Button size="xs" variant="outline" onClick={copy}>
					<Trans>Copy answers</Trans>
				</Button>
				{entry.status === "session-gone" && (
					<Button size="xs" variant="ghost" onClick={onWithdraw}>
						<Trans>Withdraw questions</Trans>
					</Button>
				)}
				<Button size="xs" variant="ghost" onClick={onDismiss}>
					<Trans>Back to the questions</Trans>
				</Button>
			</div>
		);
	}
	const [only] = entry.answers;
	const answer =
		entry.answers.length === 1
			? `“${only}”`
			: t({
					message: plural(entry.answers.length, {
						one: "# answer",
						other: "# answers",
					}),
				});
	const sent = entry.status === "sent";
	return (
		<output
			className={cn(
				"flex items-center gap-2.5 rounded-[10px] border px-3.5 py-2.5 text-xs",
				sent ? "border-green-600/40 bg-green-600/10" : "border-border bg-card",
			)}
		>
			{sent ? (
				<LuCircleCheck className="size-3.5 shrink-0 text-green-700 dark:text-green-400" />
			) : (
				<LuSend className="size-3.5 shrink-0 text-muted-foreground" />
			)}
			<span className="min-w-0 flex-1">
				{entry.status === "sent" && entry.to === "voorman"
					? t({
							message: `${sessionName} has stopped. The foreman got the questions with your answers and hands them out.`,
						})
					: entry.status === "sent"
						? t({
								message: `Arrived at ${sessionName}: ${answer}.`,
							})
						: t({ message: `On its way to ${sessionName}: ${answer}.` })}
			</span>
			{entry.status === "pending" && (
				<button
					type="button"
					onClick={onUndo}
					className="shrink-0 font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
				>
					<Trans>Undo</Trans>
				</button>
			)}
		</output>
	);
}
