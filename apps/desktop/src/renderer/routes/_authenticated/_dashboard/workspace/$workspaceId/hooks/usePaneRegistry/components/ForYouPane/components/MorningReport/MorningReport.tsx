import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { formatDateTime } from "@superset/i18n/format";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@superset/ui/select";
import { toast } from "@superset/ui/sonner";
import { useEffect, useMemo, useRef, useState } from "react";
import { SessionTabChip } from "../../../SessionsPane/components/SessionTabChip";
import { useTabAppearances } from "../../../SessionsPane/hooks/useTabAppearances";
import type { SessionReport } from "../../hooks/useSessionReports";
import type { ModelPhase } from "../../utils/buildForYouModel";
import type { PlanStatusKind } from "../../utils/planStatus";
import { ForYouCard } from "../ForYouCard";
import { ReportActionBar } from "./components/ReportActionBar";
import { ReportDecisions } from "./components/ReportDecisions";
import { ReportFacts } from "./components/ReportFacts";
import { ReportMerged } from "./components/ReportMerged";
import { ReportPlans } from "./components/ReportPlans";
import {
	type ReportPullRequest,
	ReportPullRequests,
} from "./components/ReportPullRequests";
import { ReportReplyBox } from "./components/ReportReplyBox";
import { ReportWaiting } from "./components/ReportWaiting";
import { type ReportLineModel, reportLines } from "./utils/reportLines";

export type { ReportPullRequest };

export interface ReportWaitingItem {
	id: string;
	text: string;
	context: string | null;
	/** What the action says is needed; absent for a question. */
	needed?: string | null;
	/** What happens once it is done. */
	after?: string | null;
}

export interface ReportPlan {
	key: string;
	title: string;
	kind: PlanStatusKind;
	/** One block per phase; absent shows the plan without them. */
	phases?: Pick<ModelPhase, "n" | "state" | "title">[];
}

/** Plans that show their status now: the ones the report names, and the ones that move or wait. */
const LIVE_KINDS: ReadonlySet<PlanStatusKind> = new Set([
	"you",
	"check",
	"running",
]);

export interface MorningReportProps {
	reports: SessionReport[];
	waiting: ReportWaitingItem[];
	plans: ReportPlan[];
	/** Open PRs of the project's plans, each with where it stands. */
	pullRequests?: ReportPullRequest[];
	/** Red PRs that no session repairs yet; one click asks the voorman for each. */
	toRepair?: { count: number; onRepair: () => Promise<void> };
	/** Green PRs the voorman would merge; one click, after a confirmation, asks him to merge them in this order. */
	/** `onMerge` gets the PRs the person confirmed, in the order shown. */
	toMerge?: {
		numbers: number[];
		onMerge: (numbers: number[]) => Promise<void>;
	};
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

/** The report a session wrote for the user, with its open PRs and plans beside it and one answer back. */
export function MorningReport({
	reports,
	waiting,
	plans,
	pullRequests = [],
	toRepair,
	toMerge,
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
	const [repairing, setRepairing] = useState(false);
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
		setUndo(new Set());
	}, [reportId]);

	const lines = useMemo(
		() => (report ? reportLines(report.sections) : null),
		[report],
	);
	const shownPlans = useMemo(() => {
		const named = new Set(report?.sections.plans.map((plan) => plan.planKey));
		return plans.filter(
			(plan) => named.has(plan.key) || LIVE_KINDS.has(plan.kind),
		);
	}, [plans, report]);

	if (!report || !lines) {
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
		: (about: NonNullable<ReportLineModel["about"]>) => {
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
	const repair = toRepair && toRepair.count > 0 ? toRepair : null;
	const runRepair = () => {
		if (!toRepair) return;
		setRepairing(true);
		void toRepair.onRepair().finally(() => setRepairing(false));
	};
	const merge = toMerge && toMerge.numbers.length > 0 ? toMerge : null;
	const openPullRequests = pullRequests.filter(
		({ pr }) => pr.stage !== "merged" && pr.stage !== "closed",
	);
	const written = report.createdBy === "voorman";
	const reporterLook = tabLook(report.workspaceId, report.terminalId);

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
					<ReportFacts
						report={report}
						lines={lines}
						redCount={repair?.count ?? 0}
						greenNumbers={merge?.numbers ?? []}
						waitingCount={waiting.length}
						onRepair={repair ? runRepair : undefined}
						repairing={repairing}
						onShowWaiting={onShowWaiting}
						onShowChecks={onShowChecks}
						onOpenPlan={onOpenPlan}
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
						repair={repair ? { count: repair.count, busy: repairing } : null}
						onRepair={runRepair}
					/>
				</ForYouCard>

				{waiting.length > 0 && (
					<ForYouCard
						tone="you"
						lead="you"
						title={t({ message: `Waiting on you · ${waiting.length}` })}
					>
						<ReportWaiting items={waiting} />
					</ForYouCard>
				)}

				{openPullRequests.length > 0 && (
					<ForYouCard
						title={t({ message: `Open PRs · ${openPullRequests.length}` })}
					>
						<ReportPullRequests items={openPullRequests} />
					</ForYouCard>
				)}

				{report.sections.merged.length > 0 && (
					<ForYouCard
						title={t({
							message: `Merged to dev · ${report.sections.merged.length}`,
						})}
					>
						<ReportMerged merged={report.sections.merged} onReact={react} />
					</ForYouCard>
				)}
			</div>

			<div className="flex min-w-0 flex-col gap-4">
				{report.sections.decisions.length > 0 && (
					<ForYouCard title={<Trans>Voorman's choices</Trans>}>
						<ReportDecisions
							decisions={report.sections.decisions}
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

				{shownPlans.length > 0 && (
					<ForYouCard title={<Trans>Plans</Trans>}>
						<ReportPlans plans={shownPlans} onOpenPlan={onOpenPlan} />
					</ForYouCard>
				)}

				<ReportReplyBox
					reply={report.reply}
					sessionActive={report.sessionActive}
					draft={draft}
					onDraftChange={changeDraft}
					undoCount={
						report.sections.decisions.filter((decision) =>
							undo.has(decision.id),
						).length
					}
					textareaRef={textareaRef}
					onSend={async () => {
						try {
							const known = new Set(
								report.sections.decisions.map((decision) => decision.id),
							);
							await onReply(
								report.id,
								[...undo].filter((id) => known.has(id)),
								draft.trim(),
							);
						} catch (error) {
							toast.error(errorMessage(error));
						}
					}}
				/>
			</div>
		</article>
	);
}
