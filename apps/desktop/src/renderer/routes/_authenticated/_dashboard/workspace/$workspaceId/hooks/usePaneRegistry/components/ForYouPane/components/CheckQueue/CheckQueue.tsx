import {
	ComputerQueue,
	type ComputerQueueProps,
} from "./components/ComputerQueue";
import {
	type OpenPullRequest,
	OpenPullRequests,
} from "./components/OpenPullRequests";
import { SharedCauseCard } from "./components/SharedCauseCard";
import type { SharedCause } from "./utils/sharedCausesOf";

export interface CheckQueueProps extends ComputerQueueProps {
	/** The open PRs of the project's plans. */
	pullRequests: readonly OpenPullRequest[];
	/** Red PRs that fail on one cause; empty without a planner. */
	causes: readonly SharedCause[];
}

/** Everything about checks in one place: a shared cause, the open PRs, the check computers. */
export function CheckQueue({
	pullRequests,
	causes,
	...queue
}: CheckQueueProps) {
	return (
		<div className="flex flex-col gap-3.5">
			{causes.map((cause) => (
				<SharedCauseCard key={cause.id} cause={cause} />
			))}
			<OpenPullRequests
				items={pullRequests}
				now={queue.now}
				onOpenPlan={queue.onOpenPlan}
			/>
			<ComputerQueue {...queue} />
		</div>
	);
}
