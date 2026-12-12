import { Trans, useLingui } from "@lingui/react/macro";
import { formatNumber } from "@superset/i18n/format";
import { Button } from "@superset/ui/button";
import { cn } from "@superset/ui/utils";
import { electronTrpc } from "renderer/lib/electron-trpc";
import type { ReportLineModel, ReportOutcome } from "../../utils/reportLines";

interface ReportLineProps {
	line: ReportLineModel;
	/** Puts "About …:" in the answer box; absent once the report is answered. */
	onReact?: (about: NonNullable<ReportLineModel["about"]>) => void;
}

const OUTCOME_DOT: Record<ReportOutcome, string> = {
	passed: "bg-emerald-500",
	failed: "bg-red-500",
	cancelled: "bg-muted-foreground/50",
	unknown: "bg-muted-foreground/30",
};

/** One line of a report: what happened, a link, and a way to react to it. */
export function ReportLine({ line, onReact }: ReportLineProps) {
	const { t } = useLingui();
	const openUrl = electronTrpc.external.openUrl.useMutation();
	const outcomeLabel: Record<ReportOutcome, string> = {
		passed: t({ message: "passed" }),
		failed: t({ message: "failed" }),
		cancelled: t({ message: "cancelled" }),
		unknown: t({ message: "outcome unknown" }),
	};
	const minutes =
		line.minutes === null
			? null
			: formatNumber(line.minutes, {
					style: "unit",
					unit: "minute",
					unitDisplay: "short",
					maximumFractionDigits: 0,
				});
	const about = line.about;
	return (
		<li className="group flex min-w-0 items-baseline gap-2 py-0.5">
			{line.outcome && (
				<span
					role="img"
					aria-label={outcomeLabel[line.outcome]}
					className={cn(
						"size-2 shrink-0 translate-y-[-1px] rounded-full",
						OUTCOME_DOT[line.outcome],
					)}
				/>
			)}
			<span className="min-w-0 flex-1">
				{line.link ? (
					<button
						type="button"
						className="text-left hover:underline"
						onClick={() => line.link && openUrl.mutate(line.link)}
					>
						{line.text}
					</button>
				) : (
					line.text
				)}
				{(line.detail || minutes) && (
					<span className="ml-2 text-xs text-muted-foreground">
						{[line.detail, minutes].filter(Boolean).join(" · ")}
					</span>
				)}
			</span>
			{about && onReact && (
				<Button
					variant="ghost"
					size="sm"
					className="h-6 shrink-0 px-2 text-xs text-muted-foreground"
					onClick={() => onReact(about)}
				>
					<Trans>React</Trans>
				</Button>
			)}
		</li>
	);
}
