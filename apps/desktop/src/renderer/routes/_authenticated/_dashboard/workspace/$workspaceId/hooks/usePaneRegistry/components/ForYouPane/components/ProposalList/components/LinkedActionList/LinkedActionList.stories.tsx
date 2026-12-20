import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import type { LinkedActions } from "../../../../hooks/useProposals";
import { PROPOSALS_NOW } from "../../fixtures";
import { LinkedActionList } from "./LinkedActionList";

const ITEMS: LinkedActions["items"] = [
	{
		identifier: "EX-12",
		title: "Questions about the loan bikes",
		url: "https://linear.app/example/issue/EX-12",
		createdAt: "2026-12-14T09:24:00Z",
		updatedAt: "2026-12-14T09:24:00Z",
		description:
			"**What it is about.** A loan bike that comes back still shows as lent.\n\n1. Do we build this: yes, later or no?\n2. May a bike go back without a check?",
	},
	{
		identifier: "EX-15",
		title: "Questions about a reminder for a repair that is not collected",
		url: "https://linear.app/example/issue/EX-15",
		createdAt: "2026-12-07T09:24:00Z",
		updatedAt: "2026-12-07T09:24:00Z",
		description: null,
	},
];

const READ: LinkedActions = {
	problem: null,
	readAt: PROPOSALS_NOW,
	items: ITEMS,
};

const meta = {
	component: LinkedActionList,
	args: {
		linked: READ,
		round: null,
		now: PROPOSALS_NOW,
		onOpenUrl: fn(),
		onRetry: fn(),
	},
	decorators: [
		(Story) => (
			<div className="@container max-w-[900px]">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof LinkedActionList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Waiting: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: /reminder for a repair/ }),
		);
		await userEvent.click(
			canvas.getByRole("button", { name: "Open in Linear" }),
		);
		await expect(args.onOpenUrl).toHaveBeenCalledWith(ITEMS[1]?.url);
	},
};

export const NothingWaits: Story = {
	args: { linked: { ...READ, items: [] } },
};

export const Unreachable: Story = {
	args: { linked: { ...READ, problem: "unreachable" } },
};

export const NeverRead: Story = {
	args: { linked: { problem: "unreachable", readAt: null, items: [] } },
};

export const NoAccess: Story = {
	args: { linked: { problem: "no-access", readAt: null, items: [] } },
	play: async ({ canvasElement, args }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Try again" }),
		);
		await expect(args.onRetry).toHaveBeenCalled();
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
