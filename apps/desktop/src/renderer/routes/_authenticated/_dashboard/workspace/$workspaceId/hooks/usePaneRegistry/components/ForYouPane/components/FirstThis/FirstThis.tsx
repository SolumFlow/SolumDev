import { Trans } from "@lingui/react/macro";
import { cn } from "@superset/ui/utils";
import type { ReactNode } from "react";
import { LuCircleCheck } from "react-icons/lu";
import { reportRendererError } from "renderer/lib/report-renderer-error";
import type { ForYouAction } from "renderer/routes/_authenticated/_dashboard/hooks/useForYouActions";
import type { SessionQuestionSet } from "renderer/routes/_authenticated/_dashboard/hooks/useSessionQuestions";
import { useQuestionAnswersStore } from "renderer/routes/_authenticated/_dashboard/stores/questionAnswersStore";
import { OVERVIEW_CARD_CLASS } from "../../../OverviewCard";
import type { CheckQueueWarning } from "../../hooks/useCheckQueue";
import type { ForYouModel } from "../../utils/buildForYouModel";
import { AnswerNotice } from "./components/AnswerNotice";
import { CheckWarnings } from "./components/CheckWarnings";

interface FirstThisProps {
	model: ForYouModel<ForYouAction, SessionQuestionSet>;
	/** Names of the project's workspaces; answers of other projects stay out. */
	workspaceNames: ReadonlyMap<string, string>;
	renderAction: (action: ForYouAction) => ReactNode;
	renderQuestions: (set: SessionQuestionSet) => ReactNode;
	onWithdraw: (setId: string) => Promise<void>;
	/** What the check computers need from the user. */
	checkWarnings?: CheckQueueWarning[];
	onOpenChecks?: () => void;
}

/** Every open question and action of the project, once, the ones that free the most work first. */
export function FirstThis({
	model,
	workspaceNames,
	renderAction,
	renderQuestions,
	onWithdraw,
	checkWarnings = [],
	onOpenChecks = () => {},
}: FirstThisProps) {
	const queued = useQuestionAnswersStore((state) => state.bySetId);
	const undo = useQuestionAnswersStore((state) => state.undo);
	const dismiss = useQuestionAnswersStore((state) => state.dismiss);
	const notices = Object.values(queued).filter((entry) =>
		workspaceNames.has(entry.workspaceId),
	);
	const waitingLoose = model.looseActions.filter((action) => !action.ready);
	const empty =
		model.first.length === 0 &&
		notices.length === 0 &&
		waitingLoose.length === 0 &&
		checkWarnings.length === 0;

	return (
		<section aria-labelledby="for-you-first" className="flex flex-col gap-3">
			<h2
				id="for-you-first"
				className="m-0 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
			>
				<Trans>First this</Trans>
			</h2>
			{empty && (
				<output
					className={cn(
						OVERVIEW_CARD_CLASS,
						"flex items-center gap-2.5 px-3.5 py-2.5 text-[12.5px]",
					)}
				>
					<LuCircleCheck className="size-4 text-green-700 dark:text-green-400" />
					<b>
						<Trans>Nothing waits on you.</Trans>
					</b>
				</output>
			)}
			<CheckWarnings warnings={checkWarnings} onOpenChecks={onOpenChecks} />
			{notices.map((entry) => (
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
				/>
			))}
			{(model.first.length > 0 || waitingLoose.length > 0) && (
				<div className="grid items-start gap-3.5 @[900px]:grid-cols-[repeat(auto-fill,minmax(430px,1fr))]">
					{model.first.map((thing) => (
						<div key={thing.id} className="min-w-0">
							{thing.kind === "action"
								? renderAction(thing.action)
								: renderQuestions(thing.set)}
						</div>
					))}
					{waitingLoose.map((action) => (
						<div key={action.id} className="min-w-0">
							{renderAction(action)}
						</div>
					))}
				</div>
			)}
		</section>
	);
}
