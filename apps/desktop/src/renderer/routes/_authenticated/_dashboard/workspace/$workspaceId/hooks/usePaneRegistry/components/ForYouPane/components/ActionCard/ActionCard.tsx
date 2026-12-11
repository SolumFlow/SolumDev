import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { formatRelativeTime } from "@superset/i18n/format";
import { Button } from "@superset/ui/button";
import { cn } from "@superset/ui/utils";
import type { ReactNode } from "react";
import {
	LuCalendar,
	LuClock,
	LuExternalLink,
	LuHourglass,
} from "react-icons/lu";
import { electronTrpc } from "renderer/lib/electron-trpc";
import type { ForYouAction } from "renderer/routes/_authenticated/_dashboard/hooks/useForYouActions";

interface ActionCardProps {
	action: ForYouAction;
	now: number;
	/** The command block, secret field and Done form; absent in the compact form. */
	children?: ReactNode;
}

/** What the user has to do, why, and how; the source is a button without a number. */
export function ActionCard({ action, now, children }: ActionCardProps) {
	const { t } = useLingui();
	const openUrl = electronTrpc.external.openUrl.useMutation();
	const blocks = action.blocksPhases?.length ?? 0;
	const waiting = action.status === "open" && !action.ready;
	return (
		<article
			id={actionCardId(action.id)}
			tabIndex={-1}
			className={cn(
				"flex flex-col gap-2.5 rounded-[10px] border bg-card p-3.5 text-[12.5px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
				waiting
					? "border-dashed border-border"
					: "border-amber-500/45 dark:border-amber-400/35",
			)}
		>
			<header className="flex flex-col gap-1">
				{waiting && (
					<span className="w-fit rounded border border-border px-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">
						<Trans>Later</Trans>
					</span>
				)}
				<h3 className="m-0 text-[13.5px] font-semibold leading-snug">
					{action.title}
				</h3>
				<p className="m-0 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11.5px] text-muted-foreground">
					{action.minutes !== null && action.minutes !== undefined && (
						<span className="inline-flex items-center gap-1">
							<LuClock className="size-3" />
							{t({
								message: plural(action.minutes, {
									one: "# minute",
									other: "# minutes",
								}),
							})}
						</span>
					)}
					<span className="inline-flex items-center gap-1">
						<LuCalendar className="size-3" />
						{formatRelativeTime(action.createdAt, now)}
					</span>
					{blocks > 0 && (
						<span className="font-medium text-amber-700 dark:text-amber-400">
							{t({
								message: plural(blocks, {
									one: "holds back # phase",
									other: "holds back # phases",
								}),
							})}
						</span>
					)}
					{waiting && (
						<span className="inline-flex items-center gap-1">
							<LuHourglass className="size-3" />
							{action.waitsFor === "release" || !action.waitsFor
								? t({ message: "Can only be done after the release" })
								: t({ message: `Waits for: ${action.waitsFor}` })}
						</span>
					)}
				</p>
			</header>
			{action.why && <p className="m-0 leading-relaxed">{action.why}</p>}
			{action.steps && action.steps.length > 0 && (
				<ol className="m-0 flex list-decimal flex-col gap-0.5 pl-5">
					{action.steps.map((step) => (
						<li key={step}>{step}</li>
					))}
				</ol>
			)}
			{action.source && (
				<div>
					<Button
						variant="outline"
						size="sm"
						onClick={() => {
							if (action.source) openUrl.mutate(action.source.url);
						}}
					>
						<LuExternalLink className="size-3.5" />
						{action.source.label}
					</Button>
				</div>
			)}
			{action.status !== "open" && (
				<footer className="flex flex-col gap-0.5 border-border border-t pt-2 text-xs text-muted-foreground">
					<span>
						{action.status === "done"
							? t({ message: "Done" })
							: t({ message: "No longer needed" })}
						{action.closedAt
							? ` · ${formatRelativeTime(action.closedAt, now)}`
							: ""}
						{action.note ? ` · ${action.note}` : ""}
					</span>
					{action.delivered === false && (
						<span className="text-amber-700 dark:text-amber-400">
							<Trans>
								The session that asked is no longer running. The voorman picks
								it up.
							</Trans>
						</span>
					)}
				</footer>
			)}
			{children}
		</article>
	);
}

export function actionCardId(actionId: string): string {
	return `for-you-action-${actionId}`;
}
