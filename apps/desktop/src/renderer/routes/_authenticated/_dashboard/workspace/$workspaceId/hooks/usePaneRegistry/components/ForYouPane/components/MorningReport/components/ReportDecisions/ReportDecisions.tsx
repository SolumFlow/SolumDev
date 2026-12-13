import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { cn } from "@superset/ui/utils";
import type { SessionReport } from "../../../../hooks/useSessionReports";
import { headAndBody } from "../../utils/headAndBody";
import { MoreText } from "../MoreText";

interface ReportDecisionsProps {
	decisions: SessionReport["sections"]["decisions"];
	undo: ReadonlySet<string>;
	/** Absent once the report is answered: the choice is sent. */
	onToggle?: (id: string) => void;
}

/** The choices the session made on its own: one short line each, the exact record behind it, and a way to turn it around. */
export function ReportDecisions({
	decisions,
	undo,
	onToggle,
}: ReportDecisionsProps) {
	const { t } = useLingui();
	return (
		<ul className="m-0 flex list-none flex-col divide-y divide-border p-0">
			{decisions.map((decision) => {
				const turned = undo.has(decision.id);
				const { head, body } = headAndBody(decision.text, decision.short, null);
				return (
					<li
						key={decision.id}
						className={cn(
							"flex min-w-0 items-start justify-between gap-3 px-4 py-2.5",
							turned && "bg-amber-500/10",
						)}
					>
						<span className="min-w-0 flex-1">
							<MoreText
								head={head}
								body={body}
								more={
									decision.short
										? t({ message: "technical line" })
										: t({ message: "more" })
								}
								less={
									decision.short
										? t({ message: "hide the technical line" })
										: t({ message: "less" })
								}
								headClassName={cn(
									turned && "text-muted-foreground line-through",
								)}
							/>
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
								size="xs"
								aria-pressed={turned}
								className="shrink-0 text-muted-foreground"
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
