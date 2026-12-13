import type { SessionTone } from "../../../../../../../SessionsPane/utils/sessionTone";
import type { PullRequestStatus } from "../../../../../../utils/phaseStatus";

export interface OpenPullRequest {
	pr: PullRequestStatus;
	planKey: string;
	planTitle: string | null;
	/** Green on the head shown, and the voorman would merge it. */
	canMerge: boolean;
	/** Red on a cause it shares with other pull requests; the card above covers it. */
	sharedCause: boolean;
}

export function toneOfPullRequest(item: OpenPullRequest): SessionTone {
	const { pr } = item;
	if (pr.checks === "failed") return "bad";
	if (item.canMerge) return "ok";
	if (pr.stage === "changes-requested") return "you";
	switch (pr.checks) {
		case "passed":
			return "ok";
		case "running":
		case "queued":
		case "outstanding":
			return "info";
		default:
			return "mute";
	}
}

/** What asks for attention first: red, then the user's turn, then what waits, green last. */
const ORDER: Record<SessionTone, number> = {
	bad: 0,
	you: 1,
	mute: 2,
	info: 3,
	go: 3,
	busy: 3,
	paused: 3,
	ok: 4,
};

/** Red first and green last; within one stand the lowest number first. */
export function sortOpenPullRequests(
	items: readonly OpenPullRequest[],
): OpenPullRequest[] {
	return [...items].sort(
		(a, b) =>
			ORDER[toneOfPullRequest(a)] - ORDER[toneOfPullRequest(b)] ||
			a.pr.number - b.pr.number,
	);
}
