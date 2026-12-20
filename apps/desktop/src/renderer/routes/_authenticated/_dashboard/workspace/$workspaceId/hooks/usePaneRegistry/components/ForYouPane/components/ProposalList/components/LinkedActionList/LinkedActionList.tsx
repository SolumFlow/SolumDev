import { Trans, useLingui } from "@lingui/react/macro";
import { formatClockTime, formatRelativeTime } from "@superset/i18n/format";
import { Button } from "@superset/ui/button";
import { useState } from "react";
import { CommentBody } from "renderer/components/CommentBody";
import type {
	LinkedActions,
	RoundSummary,
} from "../../../../hooks/useProposals";
import { ForYouCard } from "../../../ForYouCard";
import { WaitingRow } from "../../../WaitingRow";
import { LastRound } from "../LastRound";
import { ProposalBanner } from "../ProposalBanner";

interface LinkedActionListProps {
	linked: LinkedActions;
	round: RoundSummary | null;
	now: number;
	onOpenUrl: (url: string) => void;
	onRetry: () => void;
}

/** The questions about proposals that wait in Linear: read here, answered there. */
export function LinkedActionList({
	linked: { items, problem, readAt },
	round,
	now,
	onOpenUrl,
	onRetry,
}: LinkedActionListProps) {
	const { t } = useLingui();
	const [chosenId, setChosenId] = useState<string | null | undefined>();
	const openId =
		chosenId === null
			? null
			: (items.find(({ identifier }) => identifier === chosenId) ?? items[0])
					?.identifier;
	const time = readAt === null ? null : formatClockTime(readAt);

	return (
		<section className="flex flex-col gap-3">
			{problem && (
				<ProposalBanner
					tone="warn"
					action={
						<Button size="xs" variant="outline" onClick={onRetry}>
							<Trans>Try again</Trans>
						</Button>
					}
				>
					{problem === "no-access" ? (
						<Trans>
							Paradev has no access to Linear. Check the connection with Linear.
						</Trans>
					) : time === null ? (
						<Trans>Linear cannot be reached.</Trans>
					) : (
						t({
							message: `Linear cannot be reached. You see the proposals of ${time}.`,
						})
					)}
				</ProposalBanner>
			)}
			{(readAt !== null || items.length > 0) && (
				<ForYouCard
					tone="info"
					lead="info"
					title={
						<>
							<Trans>Proposals</Trans> · {items.length}
						</>
					}
					aside={<span className="text-muted-foreground">Linear</span>}
				>
					{items.length === 0 && (
						<p className="m-0 px-4 py-3.5 text-[13px] font-semibold">
							<Trans>You are up to date with the proposals</Trans>
						</p>
					)}
					{items.map(({ identifier, title, url, createdAt, description }) => (
						<WaitingRow
							key={identifier}
							id={`linked-${identifier}`}
							tone="info"
							label={t({ message: `Proposal: ${title}` })}
							title={title}
							hint={
								<span>
									{identifier} ·{" "}
									{formatRelativeTime(Date.parse(createdAt), now)}
								</span>
							}
							open={identifier === openId}
							onToggle={() =>
								setChosenId(identifier === openId ? null : identifier)
							}
						>
							{description && (
								<div className="[&>.comment-pane-markdown]:bg-transparent!">
									<CommentBody body={description} />
								</div>
							)}
							<p className="m-0 text-[12.5px] text-muted-foreground [text-wrap:pretty]">
								<Trans>You decide on this proposal in the task itself.</Trans>
							</p>
							<Button
								size="sm"
								className="w-fit"
								onClick={() => onOpenUrl(url)}
							>
								<Trans>Open in Linear</Trans>
							</Button>
						</WaitingRow>
					))}
					{round && (
						<footer className="flex px-4 py-2 text-xs text-muted-foreground">
							<LastRound round={round} openCount={items.length} />
						</footer>
					)}
				</ForYouCard>
			)}
		</section>
	);
}
