import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { formatClockTime } from "@superset/i18n/format";
import { Button } from "@superset/ui/button";
import { Textarea } from "@superset/ui/textarea";
import { type RefObject, useState } from "react";
import type { SessionReport } from "../../../../hooks/useSessionReports";

interface ReportReplyBoxProps {
	reply: SessionReport["reply"];
	/** The session that wrote the report still runs and gets the answer now. */
	sessionActive: boolean;
	draft: string;
	onDraftChange: (draft: string) => void;
	undoCount: number;
	onSend: () => Promise<void>;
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
	textareaRef,
}: ReportReplyBoxProps) {
	const { t } = useLingui();
	const [sending, setSending] = useState(false);
	if (reply) {
		const at = formatClockTime(reply.at);
		return (
			<section className="flex flex-col gap-1 rounded-lg border px-3 py-2 text-xs">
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
			</section>
		);
	}
	const send = () => {
		setSending(true);
		void onSend().finally(() => setSending(false));
	};
	const nothing = !draft.trim() && undoCount === 0;
	return (
		<section className="flex flex-col gap-2">
			<Textarea
				ref={textareaRef}
				value={draft}
				onChange={(event) => onDraftChange(event.target.value)}
				placeholder={t({ message: "Anything else?" })}
				aria-label={t({ message: "Your answer" })}
				rows={3}
			/>
			<div className="flex flex-wrap items-center gap-2">
				<Button size="sm" disabled={sending} onClick={send}>
					{nothing ? <Trans>All good</Trans> : <Trans>Send</Trans>}
				</Button>
				{undoCount > 0 && (
					<span className="text-xs text-muted-foreground">
						{plural(undoCount, {
							one: "# choice turned around",
							other: "# choices turned around",
						})}
					</span>
				)}
				{!sessionActive && (
					<span className="text-xs text-muted-foreground">
						<Trans>
							The reporting session no longer runs; the answer waits for the
							next one.
						</Trans>
					</span>
				)}
			</div>
		</section>
	);
}
