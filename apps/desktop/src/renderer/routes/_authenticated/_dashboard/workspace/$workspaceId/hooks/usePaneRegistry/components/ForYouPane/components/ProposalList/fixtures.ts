import type {
	ListedProposal,
	Proposal,
	ProposalsAnswer,
	WaitingChoice,
} from "../../hooks/useProposals";

export const PROPOSALS_NOW = new Date(2026, 11, 19, 12).getTime();

function proposal(
	fields: Pick<
		Proposal,
		"proposalId" | "title" | "problem" | "recommendation" | "effort"
	> &
		Partial<Proposal>,
): Proposal {
	return {
		accountId: "team-northlight",
		revision: 1,
		generation: 1,
		taskId: `task-${fields.proposalId}`,
		reportId: "report-51",
		reportVersion: 1,
		evidence: [],
		canDecide: true,
		...fields,
	};
}

export const RETURNING_BIKE = proposal({
	proposalId: "returning-bike",
	title: "A loan bike returns to the plan by itself",
	problem:
		"A loan bike that comes back still shows as lent. The mechanic looks it up and puts it back by hand.",
	recommendation:
		"Put a loan bike back in the plan as soon as the repair is collected. The bike number and the deposit stay.",
	expectedEffect:
		"One step less for each collected bike. Check this in one shop.",
	effort:
		"Medium. The plan, the collection screen and the deposit check change.",
	whyNow: "Came up in three shops in four weeks.",
	evidence: [
		{
			kind: "internal",
			visible: true,
			label: "How we work: loan bikes",
			url: "https://app.example.com/kb/loan-bikes",
		},
		{ kind: "internal", visible: false, label: null, url: null },
	],
	reportUrl: "https://app.example.com/kb/report-51",
	taskUrl: "https://linear.app/example/issue/EX-12",
	question: {
		text: "May a loan bike go back in the plan without a check when no damage is reported?",
		options: [
			{
				label: "Yes, without reported damage",
				meaning:
					"The bike is free at once. A mechanic looks first when damage is reported.",
			},
			{
				label: "No, a mechanic first",
				meaning: "Someone releases each bike. One step more.",
			},
		],
		recommended: "Yes, without reported damage",
	},
	technicalChoices: [
		"The bike keeps its number and history.",
		"Who may not see the plan now, does not see it later either.",
	],
});

export const WAITING_REPAIR = proposal({
	proposalId: "waiting-repair",
	title: "A reminder when a repair is not collected",
	problem:
		"A bike that is ready sometimes stays in the shop for weeks, and nobody follows it up.",
	recommendation:
		"Make a task for the front desk after five working days. Nothing goes to the owner by itself.",
	effort: "Small. One rule for repairs and a task that exists.",
	whyNow: "In the trial, 6 of the 20 bikes stayed too long.",
});

export const STOCK_ON_PHONE = proposal({
	proposalId: "stock-on-phone",
	revision: 2,
	title: "Count stock on your phone",
	problem:
		"Who counts in the stockroom types the numbers in later, sometimes after days.",
	recommendation:
		"Make a small screen that scans a barcode and takes a number.",
	effort: "Medium. One small new screen.",
	changes: "It became smaller: only scan and fill in a number.",
	previousDecisions: [
		{
			revision: 1,
			decision: "later",
			decidedBy: "Robin",
			decidedAt: "2026-11-23T12:00:00Z",
			note: "First finish the new stock screen",
		},
	],
});

export function openProposal(item: Proposal): ListedProposal {
	return { proposal: item, state: "open", pending: null };
}

export function waitingChoice(
	fields: Pick<WaitingChoice, "decision"> & Partial<WaitingChoice>,
): WaitingChoice {
	return {
		commandId: "00000000-0000-4000-8000-000000000001",
		expectedRevision: 1,
		generation: 1,
		answer: null,
		reason: null,
		revisitAt: null,
		revisitWhen: null,
		createdAt: PROPOSALS_NOW,
		heldUntil: null,
		mayChange: true,
		...fields,
	};
}

export function proposalsAnswer(
	proposals: ListedProposal[],
	list: Partial<NonNullable<ProposalsAnswer["list"]>> = {},
	mode: ProposalsAnswer["mode"] = "write",
): ProposalsAnswer {
	return {
		mode,
		problem: null,
		linked: null,
		round: null,
		list: {
			accountId: "team-northlight",
			reachable: true,
			allowed: true,
			readAt: new Date(2026, 11, 19, 9, 40).getTime(),
			lastRoundAt: "2026-12-14T09:24:00Z",
			dropped: 0,
			choicesLost: false,
			proposals,
			...list,
		},
	};
}

export const THREE_PROPOSALS = [
	RETURNING_BIKE,
	WAITING_REPAIR,
	STOCK_ON_PHONE,
].map(openProposal);
