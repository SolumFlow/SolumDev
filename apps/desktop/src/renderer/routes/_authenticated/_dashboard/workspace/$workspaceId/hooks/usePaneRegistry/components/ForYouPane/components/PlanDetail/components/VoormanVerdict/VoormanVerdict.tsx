import { Trans, useLingui } from "@lingui/react/macro";
import { formatRelativeTime } from "@superset/i18n/format";
import { Button } from "@superset/ui/button";
import { useState } from "react";
import {
	SessionTabChip,
	type TabLook,
} from "../../../../../SessionsPane/components/SessionTabChip";
import type { VoormanBoardData } from "../../../../hooks/useVoormanBoard";

/** An unanswered request stops blocking a new one after this. */
const REASSESS_REQUEST_COUNTS_MS = 60 * 60_000;

type Assessment = NonNullable<VoormanBoardData["assessment"]>;
type Reason = NonNullable<
	Assessment["plans"][number]["phases"][number]["reason"]
>;
type Request = VoormanBoardData["requests"][number];

interface VoormanVerdictProps {
	board: VoormanBoardData;
	planKey: string;
	planTitle: string;
	now: number;
	onReassess: () => Promise<boolean>;
	/** How the voorman's terminal tab looks; null shows a plain chip. */
	voormanLook?: TabLook | null;
}

function time(value: string | null): number | null {
	if (!value) return null;
	const parsed = Date.parse(value);
	return Number.isNaN(parsed) ? null : parsed;
}

/** What the voorman decided for this plan in his last round, and why he starts nothing. */
export function VoormanVerdict({
	board,
	planKey,
	planTitle,
	now,
	onReassess,
	voormanLook = null,
}: VoormanVerdictProps) {
	const { t } = useLingui();
	const [asking, setAsking] = useState(false);
	const reasonText: Record<Reason, string> = {
		"parent-closed": t({ message: "the main issue is closed" }),
		"missing-data": t({ message: "data is missing" }),
		"in-progress": t({ message: "already in progress" }),
		"not-todo": t({ message: "not on Todo" }),
		dependency: t({ message: "waits for another phase" }),
		"shared-file": t({ message: "shares files with running work" }),
		"no-file-list": t({ message: "its file list is missing" }),
		permission: t({ message: "needs permission" }),
		"plan-limit": t({ message: "the plan has its two sessions" }),
		"week-budget": t({ message: "the week budget is used up" }),
		"machine-capacity": t({ message: "the computer is busy" }),
		"waiting-for-merge": t({ message: "waits for a merge" }),
		"waiting-for-check": t({ message: "waits for a check" }),
		"existing-work": t({ message: "existing work is to be resumed" }),
		other: t({ message: "another reason" }),
	};
	const assessment = board.assessment;
	const verdict = assessment?.plans.find(
		(item) => item.plan === planKey || item.plan === planTitle,
	);
	const lastRequest = board.requests
		.filter(
			(request: Request) =>
				request.kind === "reassess" &&
				(request.target.plan === planKey || request.target.plan === planTitle),
		)
		.sort((a, b) => b.requestedAt - a.requestedAt)[0];
	const waitsForRound =
		lastRequest?.status === "open" &&
		now - lastRequest.requestedAt < REASSESS_REQUEST_COUNTS_MS;
	const roundAt = time(assessment?.roundAt ?? null);
	const nextAt = time(assessment?.nextRoundAt ?? null);
	const held =
		verdict?.phases.filter((phase) => phase.verdict === "held") ?? [];
	const slots = assessment?.slots;
	const next = verdict?.next ?? null;

	return (
		<div className="flex flex-col gap-1 rounded-xl border border-border bg-card px-3.5 py-2.5 shadow-sm">
			<div className="flex flex-wrap items-center gap-2.5">
				<SessionTabChip
					name={t({ message: "voorman" })}
					look={voormanLook ?? { emoji: "🧭", color: "blue", closed: false }}
				/>
				<p className="m-0 min-w-48 flex-1 text-[13px] text-muted-foreground">
					{!assessment ? (
						<Trans>The voorman has not written a round yet</Trans>
					) : next !== null ? (
						<Trans>The voorman may take phase {next} next</Trans>
					) : (
						<Trans>The voorman starts nothing in this plan now</Trans>
					)}
				</p>
				<Button
					size="sm"
					variant="outline"
					className="h-6 px-2 text-xs"
					disabled={asking || waitsForRound}
					onClick={async () => {
						setAsking(true);
						await onReassess();
						setAsking(false);
					}}
				>
					{waitsForRound ? (
						<Trans>Comes in his next round</Trans>
					) : (
						<Trans>Reassess</Trans>
					)}
				</Button>
			</div>
			<div className="flex flex-col gap-0.5 pl-0.5 text-xs">
				{roundAt !== null && (
					<span className="text-muted-foreground">
						{nextAt !== null
							? t({
									message: `Last round ${formatRelativeTime(roundAt, now)} · next ${formatRelativeTime(nextAt, now)}`,
								})
							: t({
									message: `Last round ${formatRelativeTime(roundAt, now)}`,
								})}
						{slots &&
							` · ${t({ message: `${slots.free} of ${slots.total} places free` })}`}
						{slots?.limitedBy && ` · ${slots.limitedBy}`}
					</span>
				)}
				{held.length > 0 && (
					<details>
						<summary className="cursor-pointer select-none text-muted-foreground">
							<Trans>Why other phases wait</Trans>
						</summary>
						<ul className="m-0 mt-1 flex list-none flex-col gap-0.5 p-0">
							{held.map((phase) => {
								const n = phase.phase;
								const reason = reasonText[phase.reason ?? "other"];
								return (
									<li key={n}>
										{t({ message: `Phase ${n}: ${reason}` })}
										{phase.detail && ` · ${phase.detail}`}
										{phase.source && (
											<span className="text-muted-foreground">
												{" · "}
												{phase.source}
											</span>
										)}
									</li>
								);
							})}
						</ul>
					</details>
				)}
				{lastRequest && (
					<span className="text-muted-foreground">
						{lastRequest.status === "open"
							? t({
									message: `Asked ${formatRelativeTime(lastRequest.requestedAt, now)}; he looks in his next round`,
								})
							: lastRequest.status === "taken"
								? t({ message: "The voorman is on it" })
								: lastRequest.status === "done"
									? t({ message: "The voorman reassessed the plan" })
									: t({ message: "The voorman did not do it" })}
						{lastRequest.answer && ` · ${lastRequest.answer}`}
					</span>
				)}
			</div>
		</div>
	);
}
