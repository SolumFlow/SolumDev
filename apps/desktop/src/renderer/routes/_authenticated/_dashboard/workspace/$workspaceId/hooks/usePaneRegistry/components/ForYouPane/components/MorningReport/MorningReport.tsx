import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { formatDate, formatDateTime, formatList } from "@superset/i18n/format";
import { Button } from "@superset/ui/button";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@superset/ui/select";
import { toast } from "@superset/ui/sonner";
import { useEffect, useMemo, useRef, useState } from "react";
import type { SessionReport } from "../../hooks/useSessionReports";
import type { PlanStatusKind } from "../../utils/planStatus";
import { PlanStatusChip } from "../PlanStatusChip";
import { ReportDecisions } from "./components/ReportDecisions";
import { ReportLine } from "./components/ReportLine";
import { ReportReplyBox } from "./components/ReportReplyBox";
import { ReportSection } from "./components/ReportSection";
import { type ReportLineModel, reportLines } from "./utils/reportLines";

export interface ReportWaitingItem {
	id: string;
	text: string;
	context: string | null;
}

export interface ReportPlan {
	key: string;
	title: string;
	kind: PlanStatusKind;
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
	/** Red PRs that no session repairs yet; one click asks the voorman for each. */
	toRepair?: { count: number; onRepair: () => Promise<void> };
	/** Green PRs the voorman would merge; one click, after a confirmation, asks him to merge them in this order. */
	/** `onMerge` gets the PRs the person confirmed, in the order shown. */
	toMerge?: {
		numbers: number[];
		onMerge: (numbers: number[]) => Promise<void>;
	};
	onShowWaiting: () => void;
	onMarkRead: (id: string) => Promise<void>;
	onReply: (
		id: string,
		undo: string[],
		text: string,
	) => Promise<{ delivered: boolean }>;
}

/** The report a session wrote for the user, under fixed headings, with one answer back. */
export function MorningReport({
	reports,
	waiting,
	plans,
	toRepair,
	toMerge,
	onShowWaiting,
	onMarkRead,
	onReply,
}: MorningReportProps) {
	const { t } = useLingui();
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
	const renderLines = (items: ReportLineModel[]) => (
		<ul className="m-0 flex list-none flex-col p-0">
			{items.map((line) => (
				<ReportLine key={line.key} line={line} onReact={react} />
			))}
		</ul>
	);
	const period = report.period
		? `${formatDateTime(Date.parse(report.period.from))} – ${formatDateTime(Date.parse(report.period.until))}`
		: null;

	return (
		<article
			aria-label={report.title}
			className="flex max-w-3xl flex-col gap-5"
		>
			<header className="flex flex-wrap items-center gap-x-3 gap-y-1">
				<h2 className="m-0 text-base font-semibold">{report.title}</h2>
				{reports.length > 1 && (
					<Select value={report.id} onValueChange={setChosenId}>
						<SelectTrigger
							size="sm"
							className="ml-auto h-7 w-auto text-xs"
							aria-label={t({ message: "Earlier reports" })}
						>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{reports.map((item) => (
								<SelectItem key={item.id} value={item.id}>
									{formatDate(item.createdAt, {
										weekday: "short",
										day: "numeric",
										month: "short",
									})}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				)}
			</header>

			<ReportSection title={<Trans>In short</Trans>} empty={!report.summary}>
				<p className="m-0">{report.summary}</p>
				{period && (
					<p className="m-0 text-xs text-muted-foreground">{period}</p>
				)}
			</ReportSection>

			<ReportSection
				title={<Trans>Waiting on you</Trans>}
				empty={waiting.length === 0}
			>
				<ul className="m-0 flex list-none flex-col p-0">
					{waiting.map((item) => (
						<li key={item.id} className="flex items-baseline gap-2 py-0.5">
							<span className="min-w-0 flex-1">
								{item.text}
								{item.context && (
									<span className="ml-2 text-xs text-muted-foreground">
										{item.context}
									</span>
								)}
							</span>
						</li>
					))}
				</ul>
				<div className="flex flex-wrap gap-1.5">
					<Button
						variant="ghost"
						size="sm"
						className="h-6 px-2 text-xs"
						onClick={onShowWaiting}
					>
						<Trans>Show the cards</Trans>
					</Button>
					{toRepair && toRepair.count > 0 && (
						<Button
							variant="outline"
							size="sm"
							className="h-6 px-2 text-xs"
							disabled={repairing}
							onClick={async () => {
								setRepairing(true);
								await toRepair.onRepair();
								setRepairing(false);
							}}
						>
							{t({
								message: `Let the red PRs be repaired (${toRepair.count})`,
							})}
						</Button>
					)}
					{toMerge &&
						toMerge.numbers.length > 0 &&
						(mergeStep === "idle" ? (
							<Button
								variant="outline"
								size="sm"
								className="h-6 px-2 text-xs"
								onClick={() => {
									setConfirmedKey(mergeKey);
									setMergeStep("confirm");
								}}
							>
								{t({
									message: `Merge the green PRs (${toMerge.numbers.length})`,
								})}
							</Button>
						) : (
							<span className="flex items-center gap-1.5 text-xs">
								<span>
									{t({
										message: `Merge ${formatList(toMerge.numbers.map((n) => `#${n}`))} now, in this order?`,
									})}
								</span>
								<Button
									size="sm"
									className="h-6 px-2 text-xs"
									disabled={mergeStep === "busy"}
									onClick={async () => {
										setMergeStep("busy");
										await toMerge.onMerge(toMerge.numbers);
										setMergeStep("idle");
									}}
								>
									<Trans>Merge</Trans>
								</Button>
								<Button
									variant="ghost"
									size="sm"
									className="h-6 px-2 text-xs"
									disabled={mergeStep === "busy"}
									onClick={() => setMergeStep("idle")}
								>
									<Trans>Not now</Trans>
								</Button>
							</span>
						))}
				</div>
			</ReportSection>

			<ReportSection
				title={<Trans>Ready for a release</Trans>}
				empty={lines.release.length === 0}
			>
				{renderLines(lines.release)}
			</ReportSection>

			<ReportSection
				title={<Trans>Finished or further along</Trans>}
				empty={lines.plans.length === 0}
			>
				{renderLines(lines.plans)}
			</ReportSection>

			<ReportSection
				title={<Trans>Where the plans stand</Trans>}
				empty={shownPlans.length === 0}
			>
				<ul className="m-0 flex list-none flex-col gap-1 p-0">
					{shownPlans.map((plan) => (
						<li key={plan.key} className="flex items-center gap-2">
							<span className="min-w-0 flex-1 truncate">{plan.title}</span>
							<PlanStatusChip kind={plan.kind} />
						</li>
					))}
				</ul>
			</ReportSection>

			<ReportSection
				title={<Trans>Merged to dev</Trans>}
				empty={lines.merged.length === 0}
			>
				{renderLines(lines.merged)}
			</ReportSection>

			<ReportSection
				title={<Trans context="report section">Checks</Trans>}
				empty={lines.checks.length === 0}
			>
				{renderLines(lines.checks)}
			</ReportSection>

			<ReportSection
				title={<Trans>The night</Trans>}
				empty={lines.night.length === 0}
			>
				{renderLines(lines.night)}
			</ReportSection>

			<ReportSection
				title={<Trans>Choices I made</Trans>}
				empty={report.sections.decisions.length === 0}
			>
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
			</ReportSection>

			<ReportSection
				title={<Trans>Cleaned up</Trans>}
				empty={lines.cleanedUp.length === 0}
			>
				{renderLines(lines.cleanedUp)}
			</ReportSection>

			<ReportReplyBox
				reply={report.reply}
				sessionActive={report.sessionActive}
				draft={draft}
				onDraftChange={changeDraft}
				undoCount={
					report.sections.decisions.filter((decision) => undo.has(decision.id))
						.length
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
		</article>
	);
}
