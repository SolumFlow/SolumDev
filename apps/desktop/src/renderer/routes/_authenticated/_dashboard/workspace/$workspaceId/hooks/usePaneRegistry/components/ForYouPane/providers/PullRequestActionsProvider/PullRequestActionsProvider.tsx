import { createContext, type ReactNode, useContext, useMemo } from "react";
import type { TabLook } from "../../../SessionsPane/components/SessionTabChip";
import {
	type MergeRequestInput,
	type MergeState,
	type MergeStateInput,
	mergeState,
} from "../../utils/mergeState";
import type { PullRequestStatus } from "../../utils/phaseStatus";
import {
	type RepairSessionInput,
	type RepairState,
	type RetestInput,
	type RetestRoute,
	repairState,
	type VoormanRequestInput,
} from "../../utils/repairState";

export interface PullRequestActions {
	stateOf: (pr: PullRequestStatus) => RepairState | null;
	repair: (pr: PullRequestStatus) => Promise<boolean>;
	retest: (pr: PullRequestStatus, route: RetestRoute) => Promise<boolean>;
	mergeOf: (pr: PullRequestStatus) => MergeState | null;
	/** Asks the voorman to merge these PRs now, in this order, on the heads shown. */
	merge: (prs: readonly PullRequestStatus[]) => Promise<boolean>;
	openLog: ((logId: string) => void) | null;
	lookOf: (workspaceId: string, terminalId: string) => TabLook | null;
}

const PullRequestActionsContext = createContext<PullRequestActions | null>(
	null,
);

/** Null outside a plan view, where a PR line shows no buttons. */
export function usePullRequestActions(): PullRequestActions | null {
	return useContext(PullRequestActionsContext);
}

type VoormanTarget = { pr: number; repo?: string; head?: string };

interface PullRequestActionsProviderProps {
	sessions: readonly RepairSessionInput[];
	requests: readonly (VoormanRequestInput & MergeRequestInput)[];
	retests: readonly RetestInput[];
	round: MergeStateInput["round"];
	now: number;
	voormanAlive: boolean;
	canRetestLocally: boolean;
	askVoorman: (
		kind: "repair" | "retest" | "merge",
		target: VoormanTarget,
		more?: VoormanTarget[],
	) => Promise<boolean>;
	retestInQueue: (target: {
		replaces: string;
		task: string;
		commit: string;
	}) => Promise<boolean>;
	openLog: ((logId: string) => void) | null;
	lookOf: (workspaceId: string, terminalId: string) => TabLook | null;
	children: ReactNode;
}

const targetOf = (
	pr: PullRequestStatus,
	head: string | null,
): VoormanTarget => ({
	pr: pr.number,
	...(pr.repo ? { repo: pr.repo } : {}),
	...(head ? { head } : {}),
});

/** What the PR lines of one plan can do: repair through the voorman, test again. */
export function PullRequestActionsProvider({
	sessions,
	requests,
	retests,
	round,
	now,
	voormanAlive,
	canRetestLocally,
	askVoorman,
	retestInQueue,
	openLog,
	lookOf,
	children,
}: PullRequestActionsProviderProps) {
	const value = useMemo<PullRequestActions>(
		() => ({
			stateOf: (pr) =>
				repairState({
					pr,
					sessions,
					requests,
					retests,
					voormanAlive,
					canRetestLocally,
				}),
			repair: (pr) => askVoorman("repair", targetOf(pr, pr.head)),
			retest: (pr, route) => {
				if (route.kind === "queue") {
					return retestInQueue({
						replaces: route.replaces,
						task: route.task,
						commit: route.commit,
					});
				}
				if (route.kind === "voorman") {
					return askVoorman("retest", targetOf(pr, route.head));
				}
				return Promise.resolve(false);
			},
			mergeOf: (pr) => mergeState({ pr, round, requests, voormanAlive, now }),
			merge: (prs) => {
				const [first, ...rest] = prs;
				if (!first) return Promise.resolve(false);
				return askVoorman(
					"merge",
					targetOf(first, first.head),
					rest.map((pr) => targetOf(pr, pr.head)),
				);
			},
			openLog,
			lookOf,
		}),
		[
			sessions,
			requests,
			retests,
			round,
			now,
			voormanAlive,
			canRetestLocally,
			askVoorman,
			retestInQueue,
			openLog,
			lookOf,
		],
	);
	return (
		<PullRequestActionsContext.Provider value={value}>
			{children}
		</PullRequestActionsContext.Provider>
	);
}
