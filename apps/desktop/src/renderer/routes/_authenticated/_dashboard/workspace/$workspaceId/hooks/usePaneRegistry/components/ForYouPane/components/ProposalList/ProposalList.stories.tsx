import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import type { ProposalsState } from "../../hooks/useProposals";
import {
	openProposal,
	PROPOSALS_NOW,
	proposalsAnswer,
	RETURNING_BIKE,
	THREE_PROPOSALS,
	WAITING_REPAIR,
	waitingChoice,
} from "./fixtures";
import { ProposalList } from "./ProposalList";

const CALLBACKS = {
	choose: fn(),
	undo: fn(),
	retry: fn(async () => {}),
	acknowledgeLostChoices: fn(),
	dismissNotice: fn(),
};

function state(
	answer: ProposalsState["answer"],
	notices: ProposalsState["notices"] = [],
): ProposalsState {
	return { ...CALLBACKS, answer, notices };
}

/** Keeps a choice as waiting, as the host does. */
function ListThatKeepsChoices({
	proposals,
	...props
}: Parameters<typeof ProposalList>[0]) {
	const [answer, setAnswer] = useState(proposals.answer);
	const setPending = (
		id: string,
		pending: ReturnType<typeof waitingChoice> | null,
	) =>
		setAnswer((current) => ({
			...current,
			list: current.list && {
				...current.list,
				proposals: current.list.proposals.map((listed) =>
					listed.proposal.proposalId === id ? { ...listed, pending } : listed,
				),
			},
		}));
	return (
		<ProposalList
			{...props}
			proposals={{
				...proposals,
				answer,
				choose: (proposal, choice) => {
					proposals.choose(proposal, choice);
					setPending(proposal.proposalId, waitingChoice(choice));
				},
				undo: (id) => setPending(id, null),
			}}
		/>
	);
}

const meta = {
	component: ProposalList,
	decorators: [
		(Story) => (
			<div className="@container w-[980px] bg-background p-5 text-[13px]">
				<Story />
			</div>
		),
	],
	args: {
		now: PROPOSALS_NOW,
		onOpenUrl: fn(),
		proposals: state(proposalsAnswer(THREE_PROPOSALS)),
	},
} satisfies Meta<typeof ProposalList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ParkDeclineAndAskForAPlan: Story = {
	args: { doublePressMs: 0 },
	render: (args) => <ListThatKeepsChoices {...args} />,
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: "Later" }));
		await userEvent.click(canvas.getByRole("button", { name: "In a month" }));
		await waitFor(() =>
			expect(
				canvas.getByRole("article", { name: /A reminder when a repair/ }),
			).toHaveFocus(),
		);

		await userEvent.click(canvas.getByRole("button", { name: "Decline" }));
		await userEvent.keyboard("Not now{Enter}");
		await waitFor(() =>
			expect(
				canvas.getByRole("article", { name: /Count stock/ }),
			).toHaveFocus(),
		);
		await userEvent.keyboard("1");

		await expect(
			await canvas.findByText("You are up to date with the proposals"),
		).toBeVisible();
		const choices = (
			args.proposals.choose as ReturnType<typeof fn>
		).mock.calls.map(([, choice]) => choice);
		await expect(choices).toEqual([
			{ decision: "later", revisitAt: "2027-01-19" },
			{ decision: "decline", reason: "Not now" },
			{ decision: "plan" },
		]);
	},
	beforeEach: () => {
		CALLBACKS.choose.mockClear();
	},
};

export const ADoublePressDecidesOnce: Story = {
	args: { doublePressMs: 60_000 },
	render: (args) => <ListThatKeepsChoices {...args} />,
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		canvas.getByRole("article", { name: /A loan bike/ }).focus();
		await userEvent.keyboard("1");
		await waitFor(() =>
			expect(
				canvas.getByRole("article", { name: /A reminder when a repair/ }),
			).toHaveFocus(),
		);
		await userEvent.keyboard("1");
		await expect(args.proposals.choose).toHaveBeenCalledTimes(1);
	},
	beforeEach: () => {
		CALLBACKS.choose.mockClear();
	},
};

export const UndoOpensTheProposalAgain: Story = {
	render: (args) => <ListThatKeepsChoices {...args} />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: "Work out a plan" }),
		);
		await userEvent.click(await canvas.findByRole("button", { name: "Undo" }));
		await expect(
			canvas.getByRole("button", { name: /A loan bike returns/ }),
		).toHaveAttribute("aria-expanded", "true");
	},
};

export const KeysAndEscape: Story = {
	render: (args) => <ListThatKeepsChoices {...args} />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		canvas.getByRole("article", { name: /A loan bike/ }).focus();
		await userEvent.keyboard("3");
		await expect(canvas.getByRole("textbox", { name: /Reason/ })).toHaveFocus();
		await userEvent.keyboard("4{Escape}");
		await waitFor(() =>
			expect(canvas.getByRole("button", { name: "Decline" })).toHaveFocus(),
		);
		await userEvent.keyboard("4");
		await canvas.findByRole("form", { name: /May a loan bike/ });
		canvas.getByRole("article", { name: /A loan bike/ }).focus();
		await userEvent.keyboard("2");
		await expect(
			await canvas.findByText("Your answer: No, a mechanic first"),
		).toBeVisible();
		await waitFor(() =>
			expect(
				canvas.getByRole("button", { name: "Work out a plan" }),
			).toHaveFocus(),
		);
	},
};

export const LaterTakesOneCondition: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: "Later" }));
		await userEvent.click(canvas.getByRole("button", { name: "Park" }));
		await expect(canvas.getByRole("alert")).toHaveTextContent(
			"Choose a date, or write what has to happen first.",
		);
		await userEvent.type(canvas.getByLabelText("Or on a date"), "2027-02-01");
		await userEvent.type(
			canvas.getByLabelText("Or as soon as this happens"),
			"The time sheet is done",
		);
		await userEvent.click(canvas.getByRole("button", { name: "Park" }));
		await expect(canvas.getByRole("alert")).toHaveTextContent(
			"Choose a date or an event, not both.",
		);
	},
};

export const NothingFound: Story = {
	args: { proposals: state(proposalsAnswer([])) },
};

export const TestData: Story = {
	args: { proposals: state(proposalsAnswer(THREE_PROPOSALS, {}, "fixture")) },
};

export const NotReachable: Story = {
	args: {
		proposals: state(
			proposalsAnswer(
				[
					{
						...openProposal(RETURNING_BIKE),
						pending: waitingChoice({ decision: "plan", mayChange: false }),
					},
					{
						...openProposal(WAITING_REPAIR),
						pending: waitingChoice({
							decision: "later",
							revisitWhen: "the pilot is over",
						}),
					},
				],
				{ reachable: false },
			),
		),
	},
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getAllByRole("button", { name: "Undo" }),
		).toHaveLength(1);
	},
};

export const SomeoneWasFirst: Story = {
	args: {
		proposals: state(
			proposalsAnswer([
				openProposal(WAITING_REPAIR),
				{
					proposal: {
						...RETURNING_BIKE,
						decision: "later",
						decidedBy: "Robin",
						decidedAt: "2026-12-19T12:12:00Z",
						revisitAt: "2027-02-01",
					},
					state: "later",
					pending: null,
				},
			]),
			[
				{
					proposalId: RETURNING_BIKE.proposalId,
					title: RETURNING_BIKE.title,
					kind: "already-decided",
					proposal: {
						...RETURNING_BIKE,
						decision: "later",
						decidedBy: "Robin",
						revisitAt: "2027-02-01",
					},
				},
			],
		),
	},
};

export const MayOnlyRead: Story = {
	args: {
		proposals: state(
			proposalsAnswer([
				openProposal({
					...RETURNING_BIKE,
					canDecide: false,
					taskUrl: "https://app.example.com/tasks/12",
				}),
			]),
		),
	},
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		canvas.getByRole("article", { name: /A loan bike/ }).focus();
		await userEvent.keyboard("1");
		await expect(args.proposals.choose).not.toHaveBeenCalled();
		await expect(
			canvas.getByText("Source you have no access to"),
		).toBeVisible();
	},
	beforeEach: () => {
		CALLBACKS.choose.mockClear();
	},
};

export const DecidedInLinear: Story = {
	args: { proposals: state(proposalsAnswer(THREE_PROPOSALS, {}, "read-only")) },
};

export const WaitingChoicesLost: Story = {
	args: {
		proposals: state(
			proposalsAnswer(THREE_PROPOSALS, { choicesLost: true, dropped: 1 }),
		),
	},
};

export const NoAccess: Story = {
	args: { proposals: state(proposalsAnswer([], { allowed: false })) },
};

export const NoConnectionYet: Story = {
	args: {
		proposals: state({
			mode: "read-only",
			problem: "source-unavailable",
			linked: null,
			round: null,
			list: null,
		}),
	},
};

export const Narrow: Story = {
	decorators: [
		(Story) => (
			<div className="@container w-[360px]">
				<Story />
			</div>
		),
	],
};
