import { Trans } from "@lingui/react/macro";
import type { ReactNode } from "react";
import { reportRendererError } from "renderer/lib/report-renderer-error";
import type { ForYouAction } from "renderer/routes/_authenticated/_dashboard/hooks/useForYouActions";
import type { SessionQuestionSet } from "renderer/routes/_authenticated/_dashboard/hooks/useSessionQuestions";
import { useQuestionAnswersStore } from "renderer/routes/_authenticated/_dashboard/stores/questionAnswersStore";
import type { CheckQueueWarning } from "../../hooks/useCheckQueue";
import type { ForYouModel } from "../../utils/buildForYouModel";
import { ForYouCard } from "../ForYouCard";
import { ToneChip } from "../ToneChip";
import { AnswerNotice } from "./components/AnswerNotice";
import { CheckWarnings } from "./components/CheckWarnings";
import { WaitingMeta } from "./components/WaitingMeta";

interface FirstThisProps {
	model: ForYouModel<ForYouAction, SessionQuestionSet>;
	/** Names of the project's workspaces; answers of other projects stay out. */
	workspaceNames: ReadonlyMap<string, string>;
	/** One row for an action; `meta` says where it comes from. */
	renderAction: (action: ForYouAction, meta: ReactNode) => ReactNode;
	/** One row for the questions of a session. */
	renderQuestions: (set: SessionQuestionSet, meta: ReactNode) => ReactNode;
	/** The tab chip of the session in a workspace. */
	renderSessionChip: (workspaceId: string) => ReactNode;
	onOpenPlan: (key: string) => void;
	onWithdraw: (setId: string) => Promise<void>;
	/** What the check computers need from the user. */
	checkWarnings?: CheckQueueWarning[];
	onOpenChecks?: () => void;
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
	const waiting = model.first.length;
	const hasRows = waiting > 0 || waitingLoose.length > 0;
	const empty = !hasRows && notices.length === 0 && checkWarnings.length === 0;
	const actionMeta = (
		action: ForYouAction,
		planKey: string | null,
		planTitle: string | null,
	) => (
		<WaitingMeta
			chip={renderSessionChip(action.workspaceId)}
			planTitle={planTitle}
			onOpenPlan={planKey ? () => onOpenPlan(planKey) : undefined}
			phase={action.reported?.phase ?? action.blocksPhases?.[0] ?? null}
			at={action.createdAt}
		/>
	);

	return (
		<section id="for-you-first" className="flex flex-col gap-3">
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
			{empty && (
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
			{hasRows && (
				<ForYouCard
					tone="you"
					lead="you"
					title={
						<>
							<Trans>Waiting on you</Trans>
							{waiting > 0 && <> · {waiting}</>}
						</>
					}
				>
					{model.first.map((thing) =>
						thing.kind === "action" ? (
							<div key={thing.id} className="min-w-0">
								{renderAction(
									thing.action,
									actionMeta(thing.action, thing.planKey, thing.planTitle),
								)}
							</div>
						) : (
							<div key={thing.id} className="min-w-0">
								{renderQuestions(
									thing.set,
									<WaitingMeta
										chip={renderSessionChip(thing.set.workspaceId)}
										planTitle={thing.planTitle}
										onOpenPlan={
											thing.planKey
												? () => onOpenPlan(thing.planKey as string)
												: undefined
										}
										phase={thing.set.reported?.phase ?? null}
										at={thing.set.askedAt}
									/>,
								)}
							</div>
						),
					)}
					{waitingLoose.map((action) => (
						<div key={action.id} className="min-w-0">
							{renderAction(action, actionMeta(action, null, null))}
						</div>
					))}
				</ForYouCard>
			)}
		</section>
	);
}
