import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { LuCircleCheck } from "react-icons/lu";
import { reportRendererError } from "renderer/lib/report-renderer-error";
import type { SessionQuestionSet } from "renderer/routes/_authenticated/_dashboard/hooks/useSessionQuestions";
import { useQuestionAnswersStore } from "renderer/routes/_authenticated/_dashboard/stores/questionAnswersStore";
import { QuestionCard } from "../../../QuestionCard";
import type { SessionRow } from "../../utils/deriveSessionRows";
import { AnswerNotice } from "./components/AnswerNotice";

interface QuestionCardsProps {
	rows: SessionRow[];
	sets: SessionQuestionSet[];
	now: number;
	onAnswer: (set: SessionQuestionSet, answers: string[]) => void;
	onWithdraw: (setId: string) => Promise<void>;
}

function phaseContext(row: SessionRow | undefined): string | null {
	const activity = row?.activity;
	if (!activity || activity.unreadable) return null;
	return (
		[
			activity.plan,
			activity.phase
				? `${activity.phase.current}/${activity.phase.total}`
				: null,
		]
			.filter(Boolean)
			.join(" · ") || null
	);
}

export function QuestionCards({
	rows,
	sets,
	now,
	onAnswer,
	onWithdraw,
}: QuestionCardsProps) {
	const { t } = useLingui();
	const queued = useQuestionAnswersStore((state) => state.bySetId);
	const undo = useQuestionAnswersStore((state) => state.undo);
	const dismiss = useQuestionAnswersStore((state) => state.dismiss);
	const rowById = new Map(rows.map((row) => [row.workspaceId, row]));
	const projectSets = sets.filter((set) => rowById.has(set.workspaceId));
	const notices = Object.values(queued).filter((entry) =>
		rowById.has(entry.workspaceId),
	);
	const openCount = projectSets.reduce(
		(sum, set) => sum + set.questions.length,
		0,
	);

	if (projectSets.length === 0 && notices.length === 0) {
		return (
			<output className="flex items-center gap-2.5 rounded-[10px] border border-green-600/40 bg-green-600/10 px-3.5 py-2.5 text-[12.5px]">
				<LuCircleCheck className="size-4 text-green-700 dark:text-green-400" />
				<b>
					<Trans>Nothing waits on you.</Trans>
				</b>
			</output>
		);
	}

	return (
		<section
			aria-label={t({ message: "Questions for you" })}
			className="flex flex-col gap-2.5"
		>
			<h2 className="m-0 text-[13px] font-semibold text-amber-700 dark:text-amber-400">
				{openCount > 0
					? t({
							message: plural(openCount, {
								one: "# question for you",
								other: "# questions for you",
							}),
						})
					: t({ message: "All answered" })}
				{projectSets.length > 0 && (
					<span className="font-normal text-muted-foreground">
						{" "}
						{t({
							message: plural(projectSets.length, {
								one: "from # session",
								other: "from # sessions",
							}),
						})}
					</span>
				)}
			</h2>
			{notices.map((entry) => (
				<AnswerNotice
					key={entry.setId}
					entry={entry}
					sessionName={
						rowById.get(entry.workspaceId)?.name ?? entry.workspaceId
					}
					onUndo={() => undo(entry.setId)}
					onDismiss={() => dismiss(entry.setId)}
					onWithdraw={() => {
						onWithdraw(entry.setId)
							.then(() => dismiss(entry.setId))
							.catch(reportRendererError);
					}}
				/>
			))}
			{projectSets.length > 0 && (
				<div className="grid items-start gap-3.5 @[900px]:grid-cols-[repeat(auto-fill,minmax(430px,1fr))]">
					{projectSets.map((set) => {
						const row = rowById.get(set.workspaceId);
						return (
							<QuestionCard
								key={set.id}
								set={set}
								sessionName={row?.name ?? set.workspaceId}
								context={phaseContext(row)}
								failed={row?.waitingOn.kind === "failed"}
								now={now}
								onSend={(answers) => onAnswer(set, answers)}
								onDismiss={() => onWithdraw(set.id)}
							/>
						);
					})}
				</div>
			)}
		</section>
	);
}
