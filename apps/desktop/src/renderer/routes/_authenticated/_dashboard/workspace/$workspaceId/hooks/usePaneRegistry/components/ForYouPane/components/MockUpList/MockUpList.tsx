import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import {
	Fragment,
	type ReactNode,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { LuChevronDown, LuChevronRight } from "react-icons/lu";
import { reportRendererError } from "renderer/lib/report-renderer-error";
import type {
	JustAnsweredSet,
	SessionQuestionSet,
} from "renderer/routes/_authenticated/_dashboard/hooks/useSessionQuestions";
import { useQuestionAnswersStore } from "renderer/routes/_authenticated/_dashboard/stores/questionAnswersStore";
import { questionCardId } from "../../../QuestionCard";
import { useOpenRow } from "../../hooks/useOpenRow";
import { useRequestedRow } from "../../hooks/useRequestedRow";
import type { ListedQuestions } from "../../utils/buildForYouModel";
import { EmptyList } from "../EmptyList";
import { ForYouCard } from "../ForYouCard";
import { LoadingList } from "../LoadingList";
import { WaitingMeta } from "../WaitingMeta";
import { type WaitingRowControl, waitingRowHeadId } from "../WaitingRow";
import { AnsweredRow } from "./components/AnsweredRow";
import { AnswerNotice } from "./components/AnswerNotice";
import { useJustAnswered } from "./hooks/useJustAnswered";

type Listed = ListedQuestions<SessionQuestionSet>;
export type RenderQuestions = (
	set: SessionQuestionSet,
	meta: ReactNode,
	row: WaitingRowControl,
) => ReactNode;

interface MockUpListProps {
	/** False until the host answered once. */
	loaded: boolean;
	/** Newest first. */
	mockUps: ReadonlyArray<Listed>;
	/** Cards from before question windows. */
	oldQuestions: ReadonlyArray<Listed>;
	justAnswered: ReadonlyArray<JustAnsweredSet>;
	/** Names of the project's workspaces; answers of other projects stay out. */
	workspaceNames: ReadonlyMap<string, string>;
	now: number;
	renderMockUp: RenderQuestions;
	renderQuestions: RenderQuestions;
	/** The tab chip of the session in a workspace. */
	renderSessionChip: (workspaceId: string) => ReactNode;
	onOpenPlan: (key: string) => void;
	onWithdraw: (setId: string) => Promise<void>;
	/** Sends answers that did not arrive once more. */
	onRetry?: (set: SessionQuestionSet, answers: string[]) => void;
}

/** Every mock-up that waits on the user, the newest on top, and the old question cards under one line. */
export function MockUpList({
	loaded,
	mockUps,
	oldQuestions,
	justAnswered,
	workspaceNames,
	now,
	renderMockUp,
	renderQuestions,
	renderSessionChip,
	onOpenPlan,
	onWithdraw,
	onRetry,
}: MockUpListProps) {
	const { t } = useLingui();
	const queued = useQuestionAnswersStore((state) => state.bySetId);
	const undo = useQuestionAnswersStore((state) => state.undo);
	const dismiss = useQuestionAnswersStore((state) => state.dismiss);
	const ids = useMemo(() => mockUps.map(({ set }) => set.id), [mockUps]);
	const [openId, setOpenId] = useOpenRow(ids);
	const [openOldId, setOpenOldId] = useState<string | null>(null);
	const [showOld, setShowOld] = useState(false);
	const answered = useJustAnswered(ids, justAnswered);

	const requestable = useMemo(
		() =>
			[...mockUps, ...oldQuestions].map(({ set }) => ({
				id: set.id,
				workspaceId: set.workspaceId,
				domId: questionCardId(set.id),
			})),
		[mockUps, oldQuestions],
	);
	useRequestedRow(requestable, (id) => {
		if (ids.includes(id)) {
			setOpenId(id);
			return;
		}
		setShowOld(true);
		setOpenOldId(id);
	});

	const lastOpenId = useRef<string | null>(null);
	useEffect(() => {
		const previous = lastOpenId.current;
		lastOpenId.current = openId;
		if (!openId || !previous || previous === openId) return;
		if (ids.includes(previous)) return;
		const focused = document.activeElement;
		if (focused && focused !== document.body) return;
		document
			.getElementById(waitingRowHeadId(questionCardId(openId)))
			?.focus({ preventScroll: true });
	}, [openId, ids]);

	const notices = Object.values(queued).filter((entry) => {
		if (!workspaceNames.has(entry.workspaceId)) return false;
		if (!entry.fromWindow) return true;
		if (entry.status === "failed") return !ids.includes(entry.setId);
		return entry.status !== "session-gone" && entry.status !== "session-only";
	});
	const row = (
		{ set, planKey, planTitle }: Listed,
		render: RenderQuestions,
		shownId: string | null,
		show: (id: string | null) => void,
	) => (
		<Fragment key={set.id}>
			{render(
				set,
				<WaitingMeta
					chip={renderSessionChip(set.workspaceId)}
					planTitle={planTitle}
					onOpenPlan={planKey ? () => onOpenPlan(planKey) : undefined}
					phase={set.reported?.phase ?? null}
					at={set.askedAt}
					now={now}
				/>,
				{
					open: set.id === shownId,
					onToggle: () => show(set.id === shownId ? null : set.id),
					chip: renderSessionChip(set.workspaceId),
				},
			)}
		</Fragment>
	);
	const rows = [
		...mockUps.map((item) => ({
			at: item.set.askedAt,
			row: row(item, renderMockUp, openId, setOpenId),
		})),
		...answered
			.filter((set) => !ids.includes(set.id))
			.map((set) => ({
				at: set.askedAt,
				row: (
					<AnsweredRow
						key={set.id}
						set={set}
						chip={renderSessionChip(set.workspaceId)}
					/>
				),
			})),
	].sort((a, b) => b.at - a.at);

	return (
		<div className="flex flex-col gap-3">
			{notices.map((entry) => {
				const failedSet = oldQuestions.find(
					({ set }) => set.id === entry.setId,
				)?.set;
				return (
					<AnswerNotice
						key={entry.setId}
						entry={entry}
						sessionName={
							workspaceNames.get(entry.workspaceId) ?? entry.workspaceId
						}
						onUndo={() => {
							setOpenId(entry.setId);
							undo(entry.setId);
						}}
						onDismiss={() => dismiss(entry.setId)}
						onWithdraw={() => {
							onWithdraw(entry.setId)
								.then(() => dismiss(entry.setId))
								.catch(reportRendererError);
						}}
						onRetry={
							onRetry && failedSet
								? () => onRetry(failedSet, entry.answers)
								: undefined
						}
					/>
				);
			})}
			{rows.length > 0 ? (
				<ForYouCard className="overflow-hidden">
					{rows.map((item) => item.row)}
				</ForYouCard>
			) : !loaded ? (
				<LoadingList />
			) : (
				<EmptyList title={<Trans>No mock-up waits on you.</Trans>}>
					<Trans>
						When a session proposes a mock-up, it shows here at once.
					</Trans>
				</EmptyList>
			)}
			{oldQuestions.length > 0 && (
				<div className="flex flex-col items-start gap-2">
					<Button
						size="xs"
						variant="ghost"
						className="text-muted-foreground"
						aria-expanded={showOld}
						onClick={() => setShowOld((shown) => !shown)}
					>
						{showOld ? <LuChevronDown /> : <LuChevronRight />}
						{t({
							message: plural(oldQuestions.length, {
								one: "# old question",
								other: "# old questions",
							}),
						})}
					</Button>
					{showOld && (
						<ForYouCard className="w-full overflow-hidden">
							{oldQuestions.map((item) =>
								row(item, renderQuestions, openOldId, setOpenOldId),
							)}
						</ForYouCard>
					)}
				</div>
			)}
		</div>
	);
}
