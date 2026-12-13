import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { formatDateTime } from "@superset/i18n/format";
import { Button } from "@superset/ui/button";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@superset/ui/select";
import { useEffect, useMemo, useRef, useState } from "react";
import { SessionTabChip } from "../../../SessionsPane/components/SessionTabChip";
import { useTabAppearances } from "../../../SessionsPane/hooks/useTabAppearances";
import type { SessionReport } from "../../hooks/useSessionReports";
import { ForYouCard } from "../ForYouCard";
import { HelpTip } from "../HelpTip";
import { MoreText } from "./components/MoreText";
import { ReportActionBar } from "./components/ReportActionBar";
import { ReportChecksSummary } from "./components/ReportChecksSummary";
import { ReportDecisions } from "./components/ReportDecisions";
import { ReportFacts } from "./components/ReportFacts";
import { ReportNightLog } from "./components/ReportNightLog";
import type { ReportPullRequest } from "./components/ReportPullRequests";
import { ReportReplyBox } from "./components/ReportReplyBox";
import { checkSummary } from "./utils/checkSummary";
import { headAndBody } from "./utils/headAndBody";
import { type ReportAbout, reportLines } from "./utils/reportLines";

export type { ReportPullRequest };

export interface MorningReportProps {
	reports: SessionReport[];
	/** How many questions and actions wait on the user; they show at the top of For you. */
	waitingCount: number;
	/** Open PRs of the project's plans, each with where it stands now. */
	pullRequests?: ReportPullRequest[];
	/** Green PRs the voorman would merge; one click, after a confirmation, asks him to merge them in this order. */
	/** `onMerge` gets the PRs the person confirmed, in the order shown. */
	toMerge?: {
		numbers: number[];
		onMerge: (numbers: number[]) => Promise<void>;
	};
	/** When the voorman's next round is, if he said so. */
	nextRoundAt?: number | null;
	onShowWaiting: () => void;
	onShowChecks?: () => void;
	onOpenPlan?: (planKey: string) => void;
	onMarkRead: (id: string) => Promise<void>;
	onReply: (
		id: string,
		undo: string[],
		text: string,
	) => Promise<{ delivered: boolean }>;
}

/** The report a session wrote for the user: a handful of lines, the checks as numbers, the rest on request, and one answer back. */
export function MorningReport({
	reports,
	waitingCount,
	pullRequests = [],
	toMerge,
	nextRoundAt = null,
	onShowWaiting,
	onShowChecks,
	onOpenPlan,
	onMarkRead,
	onReply,
}: MorningReportProps) {
	const { t } = useLingui();
	const tabLook = useTabAppearances();
	const [chosenId, setChosenId] = useState<string | null>(null);
	const report =
		reports.find((candidate) => candidate.id === chosenId) ?? reports[0];
	const [draft, setDraft] = useState("");
	const [sendError, setSendError] = useState<string | null>(null);
	const [mergeStepState, setMergeStep] = useState<"idle" | "confirm" | "busy">(
		"idle",
	);
	const [undo, setUndo] = useState<ReadonlySet<string>>(new Set());
	const textareaRef = useRef<HTMLTextAreaElement>(null);
	const reportId = report?.id;
	const unread = report ? report.readAt === null : false;

	const markedRef = useRef(new Set<string>());
	useEffect(() => {
		if (!reportId || !unread || markedRef.current.has(reportId)) return;
		markedRef.current.add(reportId);
		onMarkRead(reportId).catch(() => markedRef.current.delete(reportId));
	}, [reportId, unread, onMarkRead]);
	const mergeKey = toMerge?.numbers.join(",") ?? "";
	const [confirmedKey, setConfirmedKey] = useState(mergeKey);
	const mergeStep =
		mergeStepState === "confirm" && confirmedKey !== mergeKey
			? "idle"
			: mergeStepState;
	useEffect(() => {
		if (reportId === undefined) return;
		setDraft("");
		setSendError(null);
		setUndo(new Set());
	}, [reportId]);

	const lines = useMemo(
		() => (report ? reportLines(report.sections) : []),
		[report],
	);
	const checks = useMemo(
		() => (report ? checkSummary(report.sections) : null),
		[report],
	);

	if (!report) {
		return (
			<p className="text-xs text-muted-foreground">
				<Trans>No report yet.</Trans>
			</p>
		);
	}

	const answered = report.reply !== null;
	// Once the user starts an answer, a newer report must not replace it.
	const holdReport = () => setChosenId((current) => current ?? report.id);
	const changeDraft = (next: string) => {
		holdReport();
		setDraft(next);
	};
	const react = answered
		? undefined
		: (about: ReportAbout) => {
				const name = about.name;
				const prefix =
					about.kind === "plan"
						? t({ message: `About plan ${name}: ` })
						: about.kind === "pr"
							? t({ message: `About PR ${name}: ` })
							: t({ message: `About check ${name}: ` });
				changeDraft(draft.trim() ? `${draft.trimEnd()}\n${prefix}` : prefix);
				textareaRef.current?.focus();
			};
	const merge = toMerge && toMerge.numbers.length > 0 ? toMerge : null;
	const openPullRequests = pullRequests.filter(
		({ pr }) => pr.stage !== "merged" && pr.stage !== "closed",
	);
	const written = report.createdBy === "voorman";
	const reporterLook = tabLook(report.workspaceId, report.terminalId);
	const summary = report.summary
		? headAndBody(report.summary, null, null)
		: null;
	const period = report.period
		? `${formatDateTime(Date.parse(report.period.from))} – ${formatDateTime(Date.parse(report.period.until))}`
		: null;
	const decisions = report.sections.decisions;

	return (
		<article
			aria-label={report.title}
			className="grid items-start gap-4 @[920px]:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]"
		>
			<div className="flex min-w-0 flex-col gap-4">
				<ForYouCard
					title={
						<>
							<Trans>Morning report from</Trans>
							<SessionTabChip
								name={
									written
										? t({ message: "voorman" })
										: t({ message: "a session" })
								}
								look={reporterLook}
								className="normal-case tracking-normal"
							/>
						</>
					}
					aside={
						reports.length > 1 ? (
							<Select value={report.id} onValueChange={setChosenId}>
								<SelectTrigger
									size="sm"
									className="h-7 w-auto text-xs"
									aria-label={t({ message: "Earlier reports" })}
								>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									{reports.map((item) => (
										<SelectItem key={item.id} value={item.id}>
											{formatDateTime(item.createdAt)}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						) : (
							<span className="text-xs text-muted-foreground">
								{formatDateTime(report.createdAt)}
							</span>
						)
					}
				>
					{(summary || period) && (
						<p className="m-0 max-w-[72ch] px-4 pt-3 text-[13.5px]">
							{summary && (
								<MoreText
									head={summary.head}
									body={summary.body}
									more={t({ message: "more" })}
									less={t({ message: "less" })}
								/>
							)}
							{period && (
								<span className="mt-0.5 block text-xs text-muted-foreground">
									{period}
								</span>
							)}
						</p>
					)}
					<ReportFacts
						report={report}
						pullRequests={openPullRequests}
						greenNumbers={merge?.numbers ?? []}
						nextRoundAt={nextRoundAt}
						waitingCount={waitingCount}
						onShowWaiting={onShowWaiting}
						onShowChecks={onShowChecks}
						onReact={react}
					/>
					<ReportActionBar
						merge={merge ? { numbers: merge.numbers, step: mergeStep } : null}
						onAskMerge={() => {
							setConfirmedKey(mergeKey);
							setMergeStep("confirm");
						}}
						onConfirmMerge={() => {
							if (!merge) return;
							setMergeStep("busy");
							void merge
								.onMerge(merge.numbers)
								.finally(() => setMergeStep("idle"));
						}}
						onCancelMerge={() => setMergeStep("idle")}
					/>
				</ForYouCard>

				{checks && (
					<ForYouCard
						title={<Trans>Checks last night</Trans>}
						aside={
							onShowChecks && (
								<Button variant="ghost" size="xs" onClick={onShowChecks}>
									<Trans>To Checks</Trans>
								</Button>
							)
						}
					>
						<ReportChecksSummary summary={checks} onReact={react} />
					</ForYouCard>
				)}

				{lines.length > 0 && (
					<ReportNightLog
						lines={lines}
						onOpenPlan={onOpenPlan}
						onReact={react}
					/>
				)}
			</div>

			<div className="flex min-w-0 flex-col gap-4">
				{decisions.length > 0 && (
					<ForYouCard
						title={
							<span className="inline-flex items-center gap-2">
								{t({ message: `Voorman's choices · ${decisions.length}` })}
								<HelpTip
									text={t({
										message:
											"The voorman decided these himself. Turn around what you want different and send it to him.",
									})}
								/>
							</span>
						}
					>
						<ReportDecisions
							decisions={decisions}
							undo={answered ? new Set(report.reply?.undo ?? []) : undo}
							onToggle={
								answered
									? undefined
									: (id) => {
											holdReport();
											setUndo((current) => {
												const next = new Set(current);
												if (!next.delete(id)) next.add(id);
												return next;
											});
										}
							}
						/>
					</ForYouCard>
				)}

				<ReportReplyBox
					reply={report.reply}
					sessionActive={report.sessionActive}
					draft={draft}
					onDraftChange={changeDraft}
					undoCount={
						decisions.filter((decision) => undo.has(decision.id)).length
					}
					textareaRef={textareaRef}
					sendError={sendError}
					onSend={async () => {
						setSendError(null);
						try {
							const known = new Set(decisions.map((decision) => decision.id));
							await onReply(
								report.id,
								[...undo].filter((id) => known.has(id)),
								draft.trim(),
							);
						} catch (error) {
							setSendError(errorMessage(error));
						}
					}}
				/>
			</div>
		</article>
	);
}
