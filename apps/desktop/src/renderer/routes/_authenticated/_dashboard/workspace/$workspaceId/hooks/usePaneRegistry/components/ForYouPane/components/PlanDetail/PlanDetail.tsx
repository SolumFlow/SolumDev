import { type ReactNode, useMemo } from "react";
import type { ForYouAction } from "renderer/routes/_authenticated/_dashboard/hooks/useForYouActions";
import type { SessionQuestionSet } from "renderer/routes/_authenticated/_dashboard/hooks/useSessionQuestions";
import type { SessionActions } from "../../../SessionsPane/hooks/useSessionActions";
import { useTabAppearances } from "../../../SessionsPane/hooks/useTabAppearances";
import type { CheckQueueState } from "../../hooks/useCheckQueue";
import type { PlanCommands } from "../../hooks/usePlanCommands";
import type { VoormanBoard } from "../../hooks/useVoormanBoard";
import { PullRequestActionsProvider } from "../../providers/PullRequestActionsProvider";
import { repairSessionsOf } from "../../utils/repairState";
import type { PlanTableEntry } from "../PlanTable";
import { PlanDetailBody } from "./components/PlanDetailBody";

interface PlanDetailProps {
	entry: PlanTableEntry;
	commands: PlanCommands;
	actions: SessionActions;
	now: number;
	onBack: () => void;
	/** Opens the Checks tab of the overview. */
	onShowQueue?: () => void;
	renderAction: (action: ForYouAction) => ReactNode;
	renderQuestions: (set: SessionQuestionSet) => ReactNode;
	/** The voorman's last round; absent on a host that predates it. */
	voorman?: VoormanBoard;
	checkQueue?: CheckQueueState;
}

/** One plan, with what its PRs can do: repair, test again, merge. */
export function PlanDetail({
	entry,
	commands,
	actions,
	now,
	onBack,
	onShowQueue,
	renderAction,
	renderQuestions,
	voorman,
	checkQueue,
}: PlanDetailProps) {
	const tabLook = useTabAppearances();
	const targets = commands.targetsFor(entry);
	const repairSessions = useMemo(
		() => repairSessionsOf(entry.status.rows),
		[entry.status.rows],
	);
	return (
		<PullRequestActionsProvider
			sessions={repairSessions}
			requests={voorman?.data?.requests ?? []}
			retests={checkQueue?.reading?.retests ?? []}
			voormanAlive={!!targets.voorman}
			canRetestLocally={
				checkQueue?.status?.state === "allowed" && !!checkQueue.status.canRetest
			}
			askVoorman={(kind, target, more) =>
				voorman ? voorman.request(kind, target, more) : Promise.resolve(false)
			}
			round={voorman?.data?.assessment ?? null}
			now={now}
			retestInQueue={(target) =>
				checkQueue ? checkQueue.retest(target) : Promise.resolve(false)
			}
			openLog={
				checkQueue?.status?.state === "allowed" && checkQueue.status.canShowLog
					? (logId) => void checkQueue.openLog(logId)
					: null
			}
			lookOf={tabLook}
		>
			<PlanDetailBody
				entry={entry}
				commands={commands}
				actions={actions}
				now={now}
				onBack={onBack}
				onShowQueue={onShowQueue}
				renderAction={renderAction}
				renderQuestions={renderQuestions}
				voorman={voorman}
				tabLook={tabLook}
			/>
		</PullRequestActionsProvider>
	);
}
