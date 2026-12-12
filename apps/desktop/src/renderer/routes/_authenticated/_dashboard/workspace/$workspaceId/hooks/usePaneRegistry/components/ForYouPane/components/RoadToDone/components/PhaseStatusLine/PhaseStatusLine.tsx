import { cn } from "@superset/ui/utils";
import { usePhaseStatusText } from "../../../../hooks/usePhaseStatusText";
import type { PhaseStatus } from "../../../../utils/phaseStatus";
import { PullRequestLine } from "../../../PullRequestLine";

interface PhaseStatusLineProps {
	status: PhaseStatus;
	now: number;
}

/** What holds a phase: its PRs with their checks, what it waits for, and the next step. */
export function PhaseStatusLine({ status, now }: PhaseStatusLineProps) {
	const text = usePhaseStatusText();
	const progress = text.progress[status.progress];
	const next = text.next(status.next);
	const prs = status.signals.flatMap((signal) =>
		signal.kind === "pull-request" ? [signal.pr] : [],
	);
	if (!progress && !next && prs.length === 0) return null;
	return (
		<span className="mt-0.5 flex flex-col gap-0.5 text-[11.5px]">
			{progress && <span className="text-muted-foreground">{progress}</span>}
			{prs.map((pr) => (
				<PullRequestLine key={`${pr.repo}#${pr.number}`} pr={pr} now={now} />
			))}
			{next && (
				<span
					className={cn(
						"font-medium",
						status.next.owner === "you"
							? "text-orange-700 dark:text-orange-400"
							: "text-foreground",
					)}
				>
					{next}
				</span>
			)}
		</span>
	);
}
