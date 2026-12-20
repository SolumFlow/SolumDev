import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { formatDateTime, formatPercent } from "@superset/i18n/format";
import { ChevronRight } from "lucide-react";
import type { RoundSummary } from "../../../../hooks/useProposals";

interface LastRoundProps {
	round: RoundSummary;
	/** Proposals that still wait for a decision. */
	openCount: number;
}

/** When the last research round ran, what it could read, and what came of the rounds. */
export function LastRound({ round, openCount }: LastRoundProps) {
	const { t } = useLingui();
	const { sources, decisions, usagePercent, proposals, skipped } = round;
	const total = sources.length;
	const missing = sources.filter((source) => !source.read);
	const read = total - missing.length;
	const workable = decisions?.workable ?? 0;
	const decided = decisions?.decided ?? 0;
	const planned = decisions?.planned ?? 0;
	const ranAt = formatDateTime(round.finishedAt, {
		weekday: "long",
		day: "numeric",
		month: "long",
		hour: "numeric",
		minute: "2-digit",
	});
	const usage =
		usagePercent === null
			? null
			: formatPercent(usagePercent / 100, { maximumFractionDigits: 1 });

	return (
		<details className="group min-w-0 flex-1">
			<summary className="flex cursor-pointer list-none items-center gap-1 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
				<ChevronRight
					aria-hidden
					className="size-3 shrink-0 transition-transform group-open:rotate-90"
				/>
				<span>
					{t({ message: `Last round: ${ranAt}` })}
					{missing.length > 0 && (
						<>
							{" · "}
							{t({
								message: plural(missing.length, {
									one: `# of ${total} sources was missing`,
									other: `# of ${total} sources were missing`,
								}),
							})}
						</>
					)}
				</span>
			</summary>
			<ul className="m-0 mt-1.5 flex list-none flex-col gap-1 p-0 pl-4">
				<li>{t({ message: `Sources read: ${read} of ${total}` })}</li>
				{missing.map((source) => (
					<li key={source.name} className="pl-3 break-words">
						{source.name}: {source.problem}
					</li>
				))}
				<li>{t({ message: `Proposals: ${proposals}` })}</li>
				{skipped > 0 && (
					<li>
						{t({
							message: `Left out because they came up before: ${skipped}`,
						})}
					</li>
				)}
				<li>{t({ message: `Not decided yet: ${openCount}` })}</li>
				{decided > 0 && (
					<>
						<li>
							{t({
								message: `Workable in the last four rounds: ${workable} of ${decided}`,
							})}
						</li>
						<li>{t({ message: `Became a plan: ${planned}` })}</li>
					</>
				)}
				{usage && (
					<li>
						<Trans>Usage: {usage} of the week</Trans>
					</li>
				)}
			</ul>
		</details>
	);
}
