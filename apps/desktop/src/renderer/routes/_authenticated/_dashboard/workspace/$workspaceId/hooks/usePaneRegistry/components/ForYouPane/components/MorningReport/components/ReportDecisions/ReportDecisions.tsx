import { Trans } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { cn } from "@superset/ui/utils";
import type { SessionReport } from "../../../../hooks/useSessionReports";

interface ReportDecisionsProps {
	decisions: SessionReport["sections"]["decisions"];
	undo: ReadonlySet<string>;
	/** Absent once the report is answered: the choice is sent. */
	onToggle?: (id: string) => void;
}

/** The choices the session made on its own, each one the user can turn around. */
export function ReportDecisions({
	decisions,
	undo,
	onToggle,
}: ReportDecisionsProps) {
	return (
		<ul className="m-0 flex list-none flex-col gap-1 p-0">
			{decisions.map((decision) => {
				const turned = undo.has(decision.id);
				return (
					<li
						key={decision.id}
						className={cn(
							"flex min-w-0 items-baseline gap-2 rounded-md px-2 py-1",
							turned && "bg-amber-500/10",
						)}
					>
						<span className="min-w-0 flex-1">
							<span className={cn(turned && "line-through")}>
								{decision.text}
							</span>
							{decision.issue && (
								<span className="ml-2 text-xs text-muted-foreground">
									{decision.issue}
								</span>
							)}
							{turned && decision.undo && (
								<span className="mt-0.5 block text-xs text-amber-800 dark:text-amber-300">
									{decision.undo}
								</span>
							)}
						</span>
						{onToggle ? (
							<Button
								variant={turned ? "secondary" : "ghost"}
								size="sm"
								aria-pressed={turned}
								className="h-6 shrink-0 px-2 text-xs"
								onClick={() => onToggle(decision.id)}
							>
								{turned ? <Trans>Keep</Trans> : <Trans>Turn around</Trans>}
							</Button>
						) : (
							turned && (
								<span className="shrink-0 text-xs text-amber-800 dark:text-amber-300">
									<Trans>turned around</Trans>
								</span>
							)
						)}
					</li>
				);
			})}
		</ul>
	);
}
