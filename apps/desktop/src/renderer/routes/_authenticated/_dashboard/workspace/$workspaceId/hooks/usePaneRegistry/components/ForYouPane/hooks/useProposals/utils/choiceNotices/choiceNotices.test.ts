import { expect, test } from "bun:test";
import {
	openProposal,
	WAITING_REPAIR,
	waitingChoice,
} from "../../../../components/ProposalList/fixtures";
import type { ListedProposal, Proposal } from "../../useProposals";
import { noticesBetween } from "./choiceNotices";

const choice = waitingChoice({ decision: "plan" });
const before = [{ ...openProposal(WAITING_REPAIR), pending: choice }];
const listed = (change: Partial<Proposal>): ListedProposal => ({
	...openProposal({ ...WAITING_REPAIR, ...change }),
	state: change.decision ?? "open",
});
const kindsAfter = (change: Partial<Proposal>) =>
	noticesBetween(before, [listed(change)]).map((notice) => notice.kind);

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

test("a choice that still waited when the change came in is explained once it is gone", () => {
	for (const [change, kind] of [
		[
			{ decision: "decline", decisionCommandId: "of-someone-else" },
			"already-decided",
		],
		[{ revision: 2 }, "changed"],
		[{ generation: 2 }, "changed"],
		[{ canDecide: false }, "not-allowed"],
	] as const) {
		const after = listed(change);
		const notices = noticesBetween([{ ...after, pending: choice }], [after]);
		expect(notices.map((notice) => notice.kind)).toEqual([kind]);
	}
});

test("a proposal in discussion takes a plan, but no second question", () => {
	const discussed = listed({
		decision: "discuss",
		decisionCommandId: "of-someone-else",
	});
	const kindsFor = (decision: "plan" | "discuss") =>
		noticesBetween(
			[{ ...discussed, pending: waitingChoice({ decision }) }],
			[discussed],
		).map((notice) => notice.kind);
	expect(kindsFor("plan")).toEqual([]);
	expect(kindsFor("discuss")).toEqual(["already-decided"]);
});

test("a confirmed, undone or still waiting choice needs no explanation", () => {
	expect(
		kindsAfter({ decision: "plan", decisionCommandId: choice.commandId }),
	).toEqual([]);
	expect(kindsAfter({})).toEqual([]);
	expect(noticesBetween(before, before)).toEqual([]);
});
