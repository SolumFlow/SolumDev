import { useLingui } from "@lingui/react/macro";
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";

/** A small question mark that explains something on hover or focus. */
export function HelpTip({ text }: { text: string }) {
	const { t } = useLingui();
	return (
		<Tooltip delayDuration={150}>
			<TooltipTrigger asChild>
				<button
					type="button"
					aria-label={t({ message: `Explanation: ${text}` })}
					className="inline-flex size-4 shrink-0 cursor-help items-center justify-center rounded-full border border-border bg-card p-0 text-[10px] font-bold leading-none text-muted-foreground/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
				>
					?
				</button>
			</TooltipTrigger>
			<TooltipContent className="max-w-72 normal-case tracking-normal">
				{text}
			</TooltipContent>
		</Tooltip>
	);
}
