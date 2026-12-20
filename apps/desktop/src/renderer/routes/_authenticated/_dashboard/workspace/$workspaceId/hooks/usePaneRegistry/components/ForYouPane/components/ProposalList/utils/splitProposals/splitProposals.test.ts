import { expect, test } from "bun:test";
import {
	openProposal,
	PROPOSALS_NOW,
	WAITING_REPAIR,
	waitingChoice,
} from "../../fixtures";
import { splitProposals } from "./splitProposals";

const DAY = 24 * 60 * 60 * 1000;
const open = openProposal(WAITING_REPAIR);
const declined = (decidedAt: number) => ({
	...open,
	state: "decline" as const,
	proposal: {
		...WAITING_REPAIR,
		decision: "decline" as const,
		decidedAt: new Date(decidedAt).toISOString(),
	},
});
const split = (listed: typeof open | ReturnType<typeof declined>) => {
	const { open: left, decided } = splitProposals([listed], PROPOSALS_NOW);
	return [left.length, decided.length];
};

test("an unconfirmed choice leaves the open list, and a discussion stays in it", () => {
	expect(split(open)).toEqual([1, 0]);
	expect(split({ ...open, state: "discuss" })).toEqual([1, 0]);
	expect(
		split({ ...open, pending: waitingChoice({ decision: "discuss" }) }),
	).toEqual([1, 0]);
	expect(
		split({ ...open, pending: waitingChoice({ decision: "plan" }) }),
	).toEqual([0, 1]);
});

test("a decision stays in sight for a week", () => {
	expect(split(declined(PROPOSALS_NOW - DAY))).toEqual([0, 1]);
	expect(split(declined(PROPOSALS_NOW - 8 * DAY))).toEqual([0, 0]);
});
