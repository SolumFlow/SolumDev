import { useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { ForYouCard } from "../../../ForYouCard";

interface PlannerUnavailableProps {
	state:
		| { kind: "loading" }
		| { kind: "error"; message: string }
		| { kind: "unsupported" };
	onRetry: () => void;
}

const SKELETON_WIDTHS = ["w-[46%]", "w-[38%]", "w-[52%]"];

/** In place of the queue while the planner cannot be shown: it loads, it failed, or this host has none. */
export function PlannerUnavailable({
	state,
	onRetry,
}: PlannerUnavailableProps) {
	const { t } = useLingui();
	if (state.kind === "loading") {
		return (
			<ForYouCard title={t({ message: "Next" })} lead="info">
				<output
					className="block"
					aria-label={t({ message: "The planner is read…" })}
				>
					{SKELETON_WIDTHS.map((width) => (
						<div
							key={width}
							aria-hidden
							className="grid grid-cols-[28px_minmax(0,1fr)] items-start gap-3 border-b border-border px-4 py-3 last:border-b-0"
						>
							<span className="size-7 rounded-lg bg-muted" />
							<div className="flex flex-col gap-2 pt-1">
								<span className={`h-3 rounded bg-muted ${width}`} />
								<span className="h-3 w-[64%] rounded bg-muted/70" />
							</div>
						</div>
					))}
				</output>
			</ForYouCard>
		);
	}
	if (state.kind === "unsupported") {
		return (
			<ForYouCard title={t({ message: "Next" })} lead="mute">
				<div className="bg-muted/40 px-4 py-3">
					<p className="m-0 font-semibold">
						{t({ message: "This host service has no planner yet." })}
					</p>
					<p className="m-0 mt-0.5 text-muted-foreground">
						{t({
							message:
								"The order and the reasons come with a newer host service. Running now works without it.",
						})}
					</p>
				</div>
			</ForYouCard>
		);
	}
	return (
		<ForYouCard title={t({ message: "Next" })} lead="bad">
			<div
				role="alert"
				className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"
			>
				<div className="min-w-0 flex-1 basis-72">
					<p className="m-0 font-semibold">
						{t({ message: "The planner could not be read." })}
					</p>
					<p className="m-0 mt-0.5 text-muted-foreground [overflow-wrap:anywhere]">
						{state.message}
					</p>
				</div>
				<Button size="sm" variant="outline" onClick={onRetry}>
					{t({ message: "Try again" })}
				</Button>
			</div>
		</ForYouCard>
	);
}
