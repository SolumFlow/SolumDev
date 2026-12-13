import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { formatClockTime } from "@superset/i18n/format";
import { Button } from "@superset/ui/button";
import { Textarea } from "@superset/ui/textarea";
import { type RefObject, useState } from "react";
import type { SessionReport } from "../../../../hooks/useSessionReports";
import { ForYouCard } from "../../../ForYouCard";

interface ReportReplyBoxProps {
	reply: SessionReport["reply"];
	/** The session that wrote the report still runs and gets the answer now. */
	sessionActive: boolean;
	draft: string;
	onDraftChange: (draft: string) => void;
	undoCount: number;
	onSend: () => Promise<void>;
	/** Why the last try to send failed; the draft stays so the person can try again. */
	sendError?: string | null;
	textareaRef: RefObject<HTMLTextAreaElement | null>;
}

/** The answer to a report: decisions to turn around and a message, sent once. */
export function ReportReplyBox({
	reply,
	sessionActive,
	draft,
	onDraftChange,
	undoCount,
	onSend,
	sendError = null,
	textareaRef,
}: ReportReplyBoxProps) {
	const { t } = useLingui();
	const [sending, setSending] = useState(false);
	if (reply) {
		const at = formatClockTime(reply.at);
		return (
			<ForYouCard className="flex flex-col gap-1 px-4 py-3 text-xs">
				<p className="m-0 font-medium">
					<Trans>Sent {at}</Trans>
				</p>
				{reply.text && (
					<p className="m-0 whitespace-pre-wrap text-muted-foreground">
						{reply.text}
					</p>
				)}
				{!reply.delivered && (
					<p className="m-0 text-amber-800 dark:text-amber-300">
						<Trans>
							The session that wrote this report no longer runs. Your answer
							stays with the report until a session picks it up.
						</Trans>
					</p>
				)}
			</ForYouCard>
		);
	}
	const send = () => {
		setSending(true);
		void onSend().finally(() => setSending(false));
	};
	const nothing = !draft.trim() && undoCount === 0;
	return (
		<ForYouCard className="overflow-hidden">
			<Textarea
				ref={textareaRef}
				value={draft}
				onChange={(event) => onDraftChange(event.target.value)}
				placeholder={t({ message: "Something for the voorman?" })}
				aria-label={t({ message: "Your answer" })}
				rows={3}
				className="resize-y rounded-none border-0 bg-transparent px-4 py-3 shadow-none focus-visible:ring-0"
			/>
			{sendError && (
				<p
					role="alert"
					className="m-0 border-t border-red-500/30 bg-red-500/10 px-4 py-2 text-xs text-red-700 dark:text-red-300"
				>
					<Trans>
						Your answer was not sent: {sendError} It is still here; send it
						again.
					</Trans>
				</p>
			)}
			<div className="flex flex-wrap items-center justify-end gap-2 border-t border-border bg-muted/40 px-3 py-2">
				{undoCount > 0 && (
					<span className="mr-auto text-xs text-muted-foreground">
						{plural(undoCount, {
							one: "# choice turned around",
							other: "# choices turned around",
						})}
					</span>
				)}
				{!sessionActive && (
					<span className="mr-auto text-xs text-muted-foreground">
						<Trans>
							The reporting session no longer runs; the answer waits for the
							next one.
						</Trans>
					</span>
				)}
				<Button size="sm" disabled={sending || nothing} onClick={send}>
					<Trans>Send</Trans>
				</Button>
				<Button
					variant="outline"
					size="sm"
					disabled={sending || !nothing}
					onClick={send}
				>
					<Trans>Looks good</Trans>
				</Button>
			</div>
		</ForYouCard>
	);
}
