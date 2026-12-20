import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { formatClockTime, formatDateTime } from "@superset/i18n/format";
import { Button } from "@superset/ui/button";
import { useEffect, useRef, useState } from "react";
import type {
	Proposal,
	ProposalChoice,
	ProposalsState,
} from "../../hooks/useProposals";
import { ForYouCard } from "../ForYouCard";
import { ProposalCard, proposalCardId } from "../ProposalCard";
import { ChoiceNoticeBanner } from "./components/ChoiceNoticeBanner";
import { DecidedProposalRow } from "./components/DecidedProposalRow";
import { LastRound } from "./components/LastRound";
import { LinkedActionList } from "./components/LinkedActionList";
import { ProposalBanner } from "./components/ProposalBanner";
import { splitProposals } from "./utils/splitProposals";

/** The next proposal opens under the same key and pointer, so a double press must not decide it too. */
const DOUBLE_PRESS_MS = 600;

interface ProposalListProps {
	proposals: ProposalsState;
	now: number;
	onOpenUrl: (url: string) => void;
	doublePressMs?: number;
}

/** The proposals of the last round: what asks for a decision, what was decided, and when the round ran. */
export function ProposalList({
	proposals,
	now,
	onOpenUrl,
	doublePressMs = DOUBLE_PRESS_MS,
}: ProposalListProps) {
	const { t } = useLingui();
	const { answer, notices } = proposals;
	const { mode, problem, list } = answer;
	const [chosenId, setChosenId] = useState<string | null | undefined>();
	const focusNext = useRef<string | null>(null);
	const lastChoiceAt = useRef(Number.NEGATIVE_INFINITY);
	const emptyRef = useRef<HTMLDivElement>(null);

	const { open, decided } = splitProposals(list?.proposals ?? [], now);
	const ids = open.map((listed) => listed.proposal.proposalId);
	const openId =
		chosenId === null
			? null
			: (ids.find((id) => id === chosenId) ?? ids[0] ?? null);

	useEffect(() => {
		const id = focusNext.current;
		if (!id) return;
		const left = ids.filter((other) => other !== id);
		if (ids.includes(id)) return;
		focusNext.current = null;
		const next = openId ?? left[0];
		const target = next
			? document.getElementById(proposalCardId(next))
			: emptyRef.current;
		target?.focus({ preventScroll: true });
	});

	const choose = (proposal: Proposal, choice: ProposalChoice) => {
		const at = performance.now();
		if (at - lastChoiceAt.current < doublePressMs) return;
		lastChoiceAt.current = at;
		proposals.choose(proposal, choice);
		if (choice.decision === "discuss") return;
		const index = ids.indexOf(proposal.proposalId);
		setChosenId(ids[index + 1] ?? ids[index - 1]);
		focusNext.current = proposal.proposalId;
	};

	if (answer.linked) {
		return (
			<LinkedActionList
				linked={answer.linked}
				round={answer.round}
				now={now}
				onOpenUrl={onOpenUrl}
				onRetry={() => void proposals.retry()}
			/>
		);
	}
	if (!list) {
		return (
			<ProposalBanner tone="warn">
				{problem === "config-invalid" ? (
					<Trans>
						The setting for proposals cannot be read, so proposals are off.
					</Trans>
				) : (
					<Trans>
						Proposals are on, but this version of the app has no connection for
						them yet.
					</Trans>
				)}
			</ProposalBanner>
		);
	}
	if (!list.allowed) {
		return (
			<ProposalBanner tone="info">
				<Trans>You have no access to the proposals of this team.</Trans>
			</ProposalBanner>
		);
	}

	const lastRoundAt = list.lastRoundAt ? Date.parse(list.lastRoundAt) : null;
	const round = lastRoundAt
		? formatDateTime(lastRoundAt, {
				weekday: "long",
				day: "numeric",
				month: "long",
				hour: "numeric",
				minute: "2-digit",
			})
		: null;
	const sourceMissing = answer.round?.sources.some((source) => !source.read);
	const readAt = list.readAt === null ? null : formatClockTime(list.readAt);

	return (
		<section className="flex flex-col gap-3">
			{mode === "fixture" && (
				<ProposalBanner tone="warn">
					<b className="font-semibold">
						<Trans>Test data.</Trans>
					</b>{" "}
					<Trans>Your choices stay on this computer.</Trans>
				</ProposalBanner>
			)}
			{!list.reachable && (
				<ProposalBanner
					tone="warn"
					action={
						<Button
							size="xs"
							variant="outline"
							onClick={() => void proposals.retry()}
						>
							<Trans>Try again</Trans>
						</Button>
					}
				>
					{readAt === null
						? t({ message: "The proposals cannot be reached." })
						: t({
								message: `The proposals cannot be reached. You see those of ${readAt}. Your choices are kept and sent once the connection is back.`,
							})}
				</ProposalBanner>
			)}
			{list.choicesLost && (
				<ProposalBanner
					tone="warn"
					action={
						<Button
							size="xs"
							variant="outline"
							onClick={proposals.acknowledgeLostChoices}
						>
							<Trans>Got it</Trans>
						</Button>
					}
				>
					<Trans>
						Choices that still waited could not be read. They were not sent, so
						check the proposals below.
					</Trans>
				</ProposalBanner>
			)}
			{notices.map((notice) => (
				<ChoiceNoticeBanner
					key={notice.proposalId}
					notice={notice}
					onDismiss={() => proposals.dismissNotice(notice.proposalId)}
				/>
			))}
			<ForYouCard
				tone="info"
				lead="info"
				title={
					<>
						<Trans>Proposals</Trans> · {open.length}
					</>
				}
				aside={
					mode !== "read-only" &&
					open.some((listed) => listed.proposal.canDecide) && (
						<span className="hidden text-muted-foreground @[640px]:inline">
							<Trans>Keys 1 to 4 choose</Trans>
						</span>
					)
				}
			>
				{open.length === 0 && (
					<div
						ref={emptyRef}
						tabIndex={-1}
						className="flex flex-col gap-0.5 border-border border-b px-4 py-3.5 text-[13px] outline-none last:border-b-0"
					>
						<b className="font-semibold">
							{decided.length > 0 ? (
								<Trans>You are up to date with the proposals</Trans>
							) : (
								<Trans>No proposals this time</Trans>
							)}
						</b>
						{decided.length === 0 && list.reachable && !sourceMissing && (
							<span className="text-muted-foreground">
								<Trans>
									The last round found nothing that is worth your time.
								</Trans>
							</span>
						)}
					</div>
				)}
				{open.map((listed) => {
					const id = listed.proposal.proposalId;
					return (
						<ProposalCard
							key={`${id}-${listed.proposal.revision}`}
							listed={listed}
							now={now}
							access={
								mode === "read-only"
									? "elsewhere"
									: listed.proposal.canDecide
										? "decide"
										: "read"
							}
							open={id === openId}
							onToggle={() => setChosenId(id === openId ? null : id)}
							onChoose={(choice) => choose(listed.proposal, choice)}
							onUndo={() => proposals.undo(id)}
							onOpenUrl={onOpenUrl}
						/>
					);
				})}
				{decided.length > 0 && (
					<>
						<h3 className="m-0 border-border border-b bg-muted/50 px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
							<Trans context="proposals">Decided</Trans> · {decided.length}
						</h3>
						<ul className="m-0 list-none p-0 last:[&>li:last-child]:border-b-0">
							{decided.map((listed) => (
								<DecidedProposalRow
									key={listed.proposal.proposalId}
									listed={listed}
									onUndo={() => {
										proposals.undo(listed.proposal.proposalId);
										setChosenId(listed.proposal.proposalId);
									}}
								/>
							))}
						</ul>
					</>
				)}
				{(answer.round || round || list.dropped > 0) && (
					<footer className="flex flex-wrap gap-x-3 gap-y-1 px-4 py-2 text-xs text-muted-foreground">
						{answer.round ? (
							<LastRound round={answer.round} openCount={open.length} />
						) : (
							round && <span>{t({ message: `Last round: ${round}` })}</span>
						)}
						{list.dropped > 0 && (
							<span>
								{t({
									message: plural(list.dropped, {
										one: "# proposal could not be shown",
										other: "# proposals could not be shown",
									}),
								})}
							</span>
						)}
					</footer>
				)}
			</ForYouCard>
		</section>
	);
}
