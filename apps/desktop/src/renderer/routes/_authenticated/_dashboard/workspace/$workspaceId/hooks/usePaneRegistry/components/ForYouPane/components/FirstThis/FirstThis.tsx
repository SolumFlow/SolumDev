import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { reportRendererError } from "renderer/lib/report-renderer-error";
import type { ForYouAction } from "renderer/routes/_authenticated/_dashboard/hooks/useForYouActions";
import type { SessionQuestionSet } from "renderer/routes/_authenticated/_dashboard/hooks/useSessionQuestions";
import { useQuestionAnswersStore } from "renderer/routes/_authenticated/_dashboard/stores/questionAnswersStore";
import {
	QUESTION_CARD_FOCUS_EVENT,
	questionCardId,
} from "../../../QuestionCard";
import type { CheckQueueWarning } from "../../hooks/useCheckQueue";
import type { FirstThing, ForYouModel } from "../../utils/buildForYouModel";
import { actionCardId } from "../ActionCard";
import { ForYouCard } from "../ForYouCard";
import { ToneChip } from "../ToneChip";
import { WaitingMeta } from "../WaitingMeta";
import { waitingRowHeadId } from "../WaitingRow";
import { AnswerNotice } from "./components/AnswerNotice";
import { CheckWarnings } from "./components/CheckWarnings";
import {
	AUTO_OPEN,
	type OpenRowChoice,
	openRowId,
	rowsInView,
} from "./utils/openRow";

type Thing = FirstThing<ForYouAction, SessionQuestionSet>;

/** How a row stands in the list: open or closed, and the session chip of its closed head. */
export interface WaitingRowControl {
	open: boolean;
	onToggle: () => void;
	chip: ReactNode;
}

interface FirstThisProps {
	model: ForYouModel<ForYouAction, SessionQuestionSet>;
	/** Names of the project's workspaces; answers of other projects stay out. */
	workspaceNames: ReadonlyMap<string, string>;
	/** One row for an action; `meta` says where it comes from. */
	renderAction: (
		action: ForYouAction,
		meta: ReactNode,
		row: WaitingRowControl,
	) => ReactNode;
	/** One row for the questions of a session. */
	renderQuestions: (
		set: SessionQuestionSet,
		meta: ReactNode,
		row: WaitingRowControl,
	) => ReactNode;
	/** The tab chip of the session in a workspace. */
	renderSessionChip: (workspaceId: string) => ReactNode;
	onOpenPlan: (key: string) => void;
	onWithdraw: (setId: string) => Promise<void>;
	/** Sends answers that did not arrive once more. */
	onRetry?: (set: SessionQuestionSet, answers: string[]) => void;
	/** What the check computers need from the user. */
	checkWarnings?: CheckQueueWarning[];
	onOpenChecks?: () => void;
}

const IN_VIEW = 3;

function rowDomId(thing: Thing): string {
	return thing.kind === "action"
		? actionCardId(thing.action.id)
		: questionCardId(thing.set.workspaceId);
}

function rowTitle(thing: Thing): string {
	return thing.kind === "action"
		? thing.action.title
		: (thing.set.questions[0]?.header ?? "");
}

/** Every open question and action of the project once, in one orange card; the ones that free the most work first. */
export function FirstThis({
	model,
	workspaceNames,
	renderAction,
	renderQuestions,
	renderSessionChip,
	onOpenPlan,
	onWithdraw,
	onRetry,
	checkWarnings = [],
	onOpenChecks = () => {},
}: FirstThisProps) {
	const { t } = useLingui();
	const queued = useQuestionAnswersStore((state) => state.bySetId);
	const undo = useQuestionAnswersStore((state) => state.undo);
	const dismiss = useQuestionAnswersStore((state) => state.dismiss);
	const notices = Object.values(queued).filter((entry) =>
		workspaceNames.has(entry.workspaceId),
	);
	const [choice, setChoice] = useState<OpenRowChoice>(AUTO_OPEN);
	const [showAll, setShowAll] = useState(false);
	const now = model.first;
	const later = model.later;
	const nowIds = now.map((thing) => thing.id);
	const openId = openRowId(
		choice,
		nowIds,
		later.map((thing) => thing.id),
	);
	const shown = rowsInView(now, openId, showAll, IN_VIEW);
	const hidden = now.slice(shown.length);
	const openThing =
		[...now, ...later].find((thing) => thing.id === openId) ?? null;
	const openDomId = openThing ? rowDomId(openThing) : null;

	useEffect(() => {
		if (now.length === 0) {
			if (choice.kind !== "auto" && !openId) setChoice(AUTO_OPEN);
			return;
		}
		if (choice.kind === "auto" && openId)
			setChoice({ kind: "row", id: openId });
	}, [choice, openId, now.length]);

	const lastOpenId = useRef<string | null>(null);
	useEffect(() => {
		const previous = lastOpenId.current;
		lastOpenId.current = openId;
		if (!openDomId || !previous || previous === openId) return;
		if (nowIds.includes(previous)) return;
		const focused = document.activeElement;
		if (focused && focused !== document.body) return;
		document
			.getElementById(waitingRowHeadId(openDomId))
			?.focus({ preventScroll: true });
	});

	const focusRequest = useRef<string | null>(null);
	useEffect(() => {
		const onRequest = (event: Event) => {
			const workspaceId = (event as CustomEvent<string>).detail;
			const asked = now.find(
				(thing) =>
					thing.kind === "questions" && thing.set.workspaceId === workspaceId,
			);
			if (!asked) return;
			focusRequest.current = workspaceId;
			setChoice({ kind: "row", id: asked.id });
		};
		window.addEventListener(QUESTION_CARD_FOCUS_EVENT, onRequest);
		return () =>
			window.removeEventListener(QUESTION_CARD_FOCUS_EVENT, onRequest);
	}, [now]);
	useEffect(() => {
		const workspaceId = focusRequest.current;
		if (!workspaceId) return;
		const card = document.getElementById(questionCardId(workspaceId));
		if (!card) return;
		focusRequest.current = null;
		card.scrollIntoView({ block: "nearest" });
		card.focus({ preventScroll: true });
	});

	const control = (thing: Thing): WaitingRowControl => ({
		open: thing.id === openId,
		onToggle: () =>
			setChoice(
				thing.id === openId ? { kind: "none" } : { kind: "row", id: thing.id },
			),
		chip: renderSessionChip(
			thing.kind === "action"
				? thing.action.workspaceId
				: thing.set.workspaceId,
		),
	});
	const row = (thing: Thing) => {
		const openPlan = thing.planKey
			? () => onOpenPlan(thing.planKey as string)
			: undefined;
		return (
			<div key={thing.id} className="min-w-0">
				{thing.kind === "action"
					? renderAction(
							thing.action,
							<WaitingMeta
								chip={renderSessionChip(thing.action.workspaceId)}
								planTitle={thing.planTitle}
								onOpenPlan={openPlan}
								phase={
									thing.action.reported?.phase ??
									thing.action.blocksPhases?.[0] ??
									null
								}
								at={thing.action.createdAt}
							/>,
							control(thing),
						)
					: renderQuestions(
							thing.set,
							<WaitingMeta
								chip={renderSessionChip(thing.set.workspaceId)}
								planTitle={thing.planTitle}
								onOpenPlan={openPlan}
								phase={thing.set.reported?.phase ?? null}
								at={thing.set.askedAt}
							/>,
							control(thing),
						)}
			</div>
		);
	};
	const laterRows = later.length > 0 && (
		<>
			<h3 className="m-0 border-border border-b bg-muted/50 px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
				<Trans>Comes later</Trans> · {later.length}
			</h3>
			{later.map(row)}
		</>
	);
	const quiet = now.length === 0;

	return (
		<section id="for-you-first" className="flex flex-col gap-3">
			<CheckWarnings warnings={checkWarnings} onOpenChecks={onOpenChecks} />
			{notices.map((entry) => {
				const failedSet =
					entry.status === "failed"
						? now.find(
								(thing) =>
									thing.kind === "questions" && thing.set.id === entry.setId,
							)
						: undefined;
				return (
					<AnswerNotice
						key={entry.setId}
						entry={entry}
						sessionName={
							workspaceNames.get(entry.workspaceId) ?? entry.workspaceId
						}
						onUndo={() => undo(entry.setId)}
						onDismiss={() => dismiss(entry.setId)}
						onWithdraw={() => {
							onWithdraw(entry.setId)
								.then(() => dismiss(entry.setId))
								.catch(reportRendererError);
						}}
						onRetry={
							onRetry && failedSet?.kind === "questions"
								? () => onRetry(failedSet.set, entry.answers)
								: undefined
						}
					/>
				);
			})}
			{quiet && notices.length === 0 && checkWarnings.length === 0 && (
				<ForYouCard>
					<output className="flex flex-wrap items-center gap-2.5 px-3.5 py-2.5 text-[13px]">
						<ToneChip tone="ok">
							<Trans>Nothing waits on you</Trans>
						</ToneChip>
						<span className="text-muted-foreground">
							<Trans>Every session can go on without you.</Trans>
						</span>
					</output>
				</ForYouCard>
			)}
			{quiet && laterRows && <ForYouCard>{laterRows}</ForYouCard>}
			{!quiet && (
				<ForYouCard
					tone="you"
					lead="you"
					title={
						<>
							<Trans>Waiting on you</Trans> · {now.length}
						</>
					}
					aside={
						openThing?.kind === "questions" && (
							<span className="hidden text-muted-foreground @[640px]:inline">
								<Trans>Keys 1 to 4 answer</Trans>
							</span>
						)
					}
				>
					{shown.map(row)}
					{now.length > IN_VIEW && (
						<div className="flex items-center gap-3 border-border border-b px-4 py-1.5 text-xs text-muted-foreground last:border-b-0">
							<span className="min-w-0 flex-1 truncate">
								{hidden.length > 0 &&
									t({
										message: `${hidden.length} more: ${hidden.map(rowTitle).join(" · ")}`,
									})}
							</span>
							<Button
								size="xs"
								variant="ghost"
								onClick={() => {
									if (hidden.length > 0) {
										setShowAll(true);
										return;
									}
									setShowAll(false);
									if (nowIds.indexOf(openId ?? "") >= IN_VIEW)
										setChoice({ kind: "none" });
								}}
							>
								{hidden.length > 0
									? t({ message: `Show all ${now.length}` })
									: t({ message: "Show fewer" })}
							</Button>
						</div>
					)}
					{laterRows}
				</ForYouCard>
			)}
		</section>
	);
}
