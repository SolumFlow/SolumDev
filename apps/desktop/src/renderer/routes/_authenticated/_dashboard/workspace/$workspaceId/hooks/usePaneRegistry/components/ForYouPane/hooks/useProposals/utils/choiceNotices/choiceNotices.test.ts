import { expect, test } from "bun:test";
import {
	openProposal,
	WAITING_REPAIR,
	waitingChoice,
} from "../../../../components/ProposalList/fixtures";
import type { Proposal } from "../../useProposals";
import { noticesBetween } from "./choiceNotices";

const choice = waitingChoice({ decision: "plan" });
const before = [{ ...openProposal(WAITING_REPAIR), pending: choice }];
const kindsAfter = (change: Partial<Proposal>) =>
	noticesBetween(before, [openProposal({ ...WAITING_REPAIR, ...change })]).map(
		(notice) => notice.kind,
	);

test("a waiting choice that did not become the decision is explained", () => {
	expect(
		kindsAfter({ decision: "decline", decisionCommandId: "of-someone-else" }),
	).toEqual(["already-decided"]);
	expect(kindsAfter({ revision: 2 })).toEqual(["changed"]);
	expect(kindsAfter({ generation: 2 })).toEqual(["changed"]);
	expect(kindsAfter({ canDecide: false })).toEqual(["not-allowed"]);
	expect(noticesBetween(before, []).map((notice) => notice.kind)).toEqual([
		"gone",
	]);
});

test("a confirmed, undone or still waiting choice needs no explanation", () => {
	expect(
		kindsAfter({ decision: "plan", decisionCommandId: choice.commandId }),
	).toEqual([]);
	expect(kindsAfter({})).toEqual([]);
	expect(noticesBetween(before, before)).toEqual([]);
});
