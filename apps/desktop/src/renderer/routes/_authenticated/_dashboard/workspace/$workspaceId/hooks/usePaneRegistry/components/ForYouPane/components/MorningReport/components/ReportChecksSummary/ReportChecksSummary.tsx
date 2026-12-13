import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { formatList, formatNumber } from "@superset/i18n/format";
import { Button } from "@superset/ui/button";
import { useState } from "react";
import { LuCircleX } from "react-icons/lu";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { HelpTip } from "../../../HelpTip";
import type { ReportCheckSummary } from "../../utils/checkSummary";
import type { ReportAbout } from "../../utils/reportLines";

const MAX_NAMES = 4;

const minutesText = (minutes: number) =>
	formatNumber(minutes, {
		style: "unit",
		unit: "minute",
		unitDisplay: "long",
		maximumFractionDigits: 0,
	});

interface ReportChecksSummaryProps {
	summary: ReportCheckSummary;
	/** Puts "About check …:" in the answer box; absent once the report is answered. */
	onReact?: (about: ReportAbout) => void;
}

/** The checks of the night as one bar and four numbers; only the red runs are rows, and only when asked for. */
export function ReportChecksSummary({
	summary,
	onReact,
}: ReportChecksSummaryProps) {
	const { t } = useLingui();
	const [showRed, setShowRed] = useState(false);
	const openUrl = electronTrpc.external.openUrl.useMutation();
	const { ran, failed, passed, cancelled, unknown, red } = summary;
	const names = formatList(summary.names.slice(0, MAX_NAMES));
	const average =
		summary.averageMinutes === null
			? null
			: minutesText(summary.averageMinutes);
	const listed = formatNumber(summary.listed);
	const segments = [
		{ key: "failed", count: failed, className: "bg-red-600" },
		{ key: "passed", count: passed, className: "bg-emerald-600" },
		{
			key: "rest",
			count: cancelled + unknown,
			className: "bg-muted-foreground/30",
		},
	].filter((segment) => segment.count > 0);
	return (
		<div className="flex flex-col gap-2.5 px-4 py-3">
			<div
				role="img"
				aria-label={t({
					message: `${ran} runs: ${failed} red, ${passed} green, ${cancelled + unknown} without a result`,
				})}
				className="flex h-2 gap-px overflow-hidden rounded-full bg-muted"
			>
				{segments.map((segment) => (
					<span
						key={segment.key}
						className={`min-w-1.5 ${segment.className}`}
						style={{ flexGrow: segment.count }}
					/>
				))}
			</div>
			<p className="m-0 flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums">
				<span>
					<Trans>
						<b className="font-semibold">{formatNumber(ran)}</b> ran
					</Trans>
				</span>
				<span className={failed > 0 ? "text-red-600 dark:text-red-400" : ""}>
					<Trans>
						<b className="font-semibold">{formatNumber(failed)}</b> red
					</Trans>
				</span>
				<span>
					<Trans>
						<b className="font-semibold">{formatNumber(passed)}</b> green
					</Trans>
				</span>
				{cancelled > 0 && (
					<span className="text-muted-foreground">
						<Trans>
							<b className="font-semibold">{formatNumber(cancelled)}</b>{" "}
							cancelled
						</Trans>
					</span>
				)}
				{unknown > 0 && (
					<span className="inline-flex items-center gap-1.5 text-muted-foreground">
						<span>
							<Trans>
								<b className="font-semibold">{formatNumber(unknown)}</b> without
								a result
							</Trans>
						</span>
						<HelpTip
							text={t({
								message: "The report gives no outcome for these runs.",
							})}
						/>
					</span>
				)}
			</p>
			<p className="m-0 max-w-[72ch] text-xs text-muted-foreground">
				{summary.names.length > 0 &&
					t({
						message: plural(summary.names.length, {
							one: `These are runs, not different tests: the report names # check (${names}), run again and again.`,
							other: `These are runs, not different tests: the report names # checks (${names}), run again and again.`,
						}),
					})}{" "}
				{average && t({ message: `One run takes ${average} on average.` })}{" "}
				{summary.counted === "rows"
					? t({
							message: plural(summary.listed, {
								one: "Counted over the # run this report lists.",
								other: "Counted over the # runs this report lists.",
							}),
						})
					: summary.listed < ran &&
						t({ message: `The report lists ${listed} of them.` })}
			</p>
			{red.length > 0 && (
				<div>
					<Button
						variant="ghost"
						size="xs"
						aria-expanded={showRed}
						onClick={() => setShowRed((current) => !current)}
					>
						{showRed
							? t({ message: "Hide the red runs" })
							: t({
									message: plural(red.length, {
										one: "Show the # red run",
										other: "Show the # red runs",
									}),
								})}
					</Button>
				</div>
			)}
			{showRed && (
				<ul className="m-0 flex list-none flex-col divide-y divide-border rounded-lg border border-border p-0">
					{red.map((row, index) => {
						const target = row.pr ? `#${row.pr}` : row.branch;
						const log = row.log;
						const facts = [
							target,
							row.minutes === null ? null : minutesText(row.minutes),
							row.computer,
						].filter(Boolean);
						return (
							<li
								// biome-ignore lint/suspicious/noArrayIndexKey: a report lists the same check on the same PR more than once
								key={index}
								className="grid grid-cols-[18px_minmax(0,1fr)_auto] items-start gap-2 px-3 py-2"
							>
								<LuCircleX aria-hidden className="mt-0.5 size-4 text-red-600" />
								<span className="min-w-0 break-words">
									<b className="font-semibold">{row.name}</b>
									{facts.length > 0 && ` · ${facts.join(" · ")}`}
									{row.cause && (
										<span className="block text-xs text-muted-foreground">
											{row.cause}
										</span>
									)}
								</span>
								<span className="flex shrink-0 items-center gap-1">
									{onReact && (
										<Button
											variant="ghost"
											size="xs"
											className="text-muted-foreground"
											onClick={() =>
												onReact({
													kind: "check",
													name: [row.name, target].filter(Boolean).join(" "),
												})
											}
										>
											<Trans>React</Trans>
										</Button>
									)}
									{log && (
										<Button
											variant="outline"
											size="xs"
											onClick={() => openUrl.mutate(log)}
										>
											<Trans>Log</Trans>
										</Button>
									)}
								</span>
							</li>
						);
					})}
				</ul>
			)}
		</div>
	);
}
