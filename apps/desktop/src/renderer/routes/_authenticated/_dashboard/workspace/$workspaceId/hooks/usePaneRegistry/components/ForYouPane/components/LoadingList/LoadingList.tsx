import { useLingui } from "@lingui/react/macro";
import { ForYouCard } from "../ForYouCard";

/** Holds the place of a list while its rows are on their way, so it never says too early that nothing waits. */
export function LoadingList() {
	const { t } = useLingui();
	return (
		<ForYouCard>
			<output
				aria-label={t({ message: "Loading" })}
				className="flex flex-col motion-safe:animate-pulse"
			>
				{["w-2/5", "w-1/2", "w-1/3"].map((width) => (
					<div
						key={width}
						className="flex items-center gap-2.5 border-t border-border px-4 py-3.5 first:border-t-0"
					>
						<span className="size-2 shrink-0 rounded-full bg-muted-foreground/20" />
						<span className={`h-3.5 rounded bg-muted-foreground/15 ${width}`} />
					</div>
				))}
			</output>
		</ForYouCard>
	);
}
