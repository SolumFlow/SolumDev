import { useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { Textarea } from "@superset/ui/textarea";
import { useId, useRef, useState } from "react";
import { LuMessageSquare } from "react-icons/lu";
import type { TabLook } from "../../../../../SessionsPane/components/SessionTabChip";
import type { PlanRecipient } from "../../../../utils/planRecipients";
import { RecipientChoice } from "./components/RecipientChoice";
import { recipientKey } from "./utils/recipientKey";

interface PlanMessageBoxProps {
	/** Ready sentences, already in the user's language. */
	suggestions: string[];
	voorman: PlanRecipient | null;
	/** The living sessions that may get it, confirmed first. */
	sessions: PlanRecipient[];
	/** The one confirmed session, chosen until the user picks another. */
	defaultTerminalId: string | null;
	/** How each session's terminal tab looks; absent shows plain chips. */
	lookOf?: (recipient: PlanRecipient) => TabLook | null;
	/** Resolves true when the message went out. */
	onSend: (
		text: string,
		recipient: PlanRecipient,
		requestId: string,
	) => Promise<boolean>;
}

/**
 * The user's own words about a plan, to the one agent shown under the box.
 * When that agent stops, the text stays and the user chooses again.
 */
export function PlanMessageBox({
	suggestions,
	voorman,
	sessions,
	defaultTerminalId,
	lookOf,
	onSend,
}: PlanMessageBoxProps) {
	const { t } = useLingui();
	const id = useId();
	const [text, setText] = useState("");
	const [sending, setSending] = useState(false);
	const [picked, setPicked] = useState<string | null>(null);
	const requestId = useRef(crypto.randomUUID());

	const all = voorman ? [voorman, ...sessions] : sessions;
	const byKey = new Map(all.map((item) => [recipientKey(item), item]));
	const fallback = sessions.find(
		(item) => item.terminalId === defaultTerminalId,
	);
	const chosenKey = picked ?? (fallback ? recipientKey(fallback) : null);
	const chosen = chosenKey ? (byKey.get(chosenKey) ?? null) : null;
	const lost = picked !== null && chosen === null;

	const freshRequest = () => {
		requestId.current = crypto.randomUUID();
	};
	/** Once there is text, the shown recipient is fixed: a new one needs a new choice. */
	const write = (next: string) => {
		if (picked === null && chosenKey !== null && next.trim()) {
			setPicked(chosenKey);
		}
		setText(next);
		freshRequest();
	};
	const choose = (key: string) => {
		setPicked(key);
		freshRequest();
	};
	const send = async () => {
		if (!text.trim() || sending || !chosen) return;
		setSending(true);
		const sent = await onSend(text.trim(), chosen, requestId.current);
		setSending(false);
		if (sent) {
			setText("");
			setPicked(null);
			freshRequest();
		}
	};
	return (
		<section
			aria-label={t({ message: "Message about this plan" })}
			className="overflow-hidden rounded-xl border border-border bg-card shadow-sm"
		>
			{suggestions.length > 0 && (
				<div className="flex flex-wrap gap-1.5 px-4 pt-3">
					{suggestions.map((words) => (
						<button
							key={words}
							type="button"
							onClick={() => write(words)}
							className="rounded-full border border-border px-2.5 py-0.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
						>
							{words}
						</button>
					))}
				</div>
			)}
			<Textarea
				id={id}
				value={text}
				onChange={(event) => write(event.target.value)}
				onKeyDown={(event) => {
					if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
						event.preventDefault();
						void send();
					}
				}}
				aria-label={t({ message: "Message about this plan" })}
				placeholder={t({ message: "Message about this plan" })}
				className="min-h-[60px] resize-y rounded-none border-0 bg-transparent px-4 py-3 text-[13px] shadow-none focus-visible:ring-0 dark:bg-transparent"
			/>
			<div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-border bg-muted/40 px-3 py-2">
				<RecipientChoice
					voorman={voorman}
					sessions={sessions}
					chosen={chosen ? chosenKey : null}
					onChoose={choose}
					lookOf={lookOf}
				/>
				<div className="ml-auto flex items-center gap-2">
					<p className="m-0 text-xs text-muted-foreground" aria-live="polite">
						{lost
							? t({
									message:
										"The session you chose stopped. Your text stays; choose who gets it.",
								})
							: chosen
								? null
								: t({ message: "Choose who gets it" })}
					</p>
					<Button
						size="sm"
						disabled={!text.trim() || sending || !chosen}
						onClick={() => void send()}
					>
						<LuMessageSquare />
						{t({ message: "Send" })}
						<kbd className="ml-0.5 text-[10px] opacity-70">⌘↵</kbd>
					</Button>
				</div>
			</div>
		</section>
	);
}
