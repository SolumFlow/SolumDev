import { useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { Textarea } from "@superset/ui/textarea";
import { useId, useState } from "react";

interface PlanMessageBoxProps {
	/** Ready sentences, already in the user's language. */
	suggestions: string[];
	/** Who gets the message, in one short sentence. */
	routeText: string;
	/** Resolves true when the message went out. */
	onSend: (text: string) => Promise<boolean>;
}

/** The user's own words about a plan, with ready sentences to start from. */
export function PlanMessageBox({
	suggestions,
	routeText,
	onSend,
}: PlanMessageBoxProps) {
	const { t } = useLingui();
	const id = useId();
	const [text, setText] = useState("");
	const [sending, setSending] = useState(false);
	const send = async () => {
		if (!text.trim() || sending) return;
		setSending(true);
		const sent = await onSend(text.trim());
		setSending(false);
		if (sent) setText("");
	};
	return (
		<section
			aria-labelledby={id}
			className="flex flex-col gap-2 rounded-[10px] border border-border bg-card px-3.5 py-3"
		>
			<h2
				id={id}
				className="m-0 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
			>
				{t({ message: "Message about this plan" })}
			</h2>
			<div className="flex flex-wrap gap-1.5">
				{suggestions.map((words) => (
					<button
						key={words}
						type="button"
						onClick={() => setText(words)}
						className="rounded-full border border-border px-2.5 py-0.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
					>
						{words}
					</button>
				))}
			</div>
			<Textarea
				value={text}
				onChange={(event) => setText(event.target.value)}
				onKeyDown={(event) => {
					if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
						event.preventDefault();
						void send();
					}
				}}
				aria-label={t({ message: "Message about this plan" })}
				placeholder={t({
					message: "A message to the voorman about this plan…",
				})}
				className="min-h-14 text-[13px]"
			/>
			<div className="flex flex-wrap items-center justify-between gap-2">
				<p className="m-0 text-[11px] text-muted-foreground">{routeText}</p>
				<Button
					size="sm"
					disabled={!text.trim() || sending}
					onClick={() => void send()}
				>
					{t({ message: "Send" })}
					<kbd className="ml-1.5 text-[10px] opacity-70">⌘↵</kbd>
				</Button>
			</div>
		</section>
	);
}
