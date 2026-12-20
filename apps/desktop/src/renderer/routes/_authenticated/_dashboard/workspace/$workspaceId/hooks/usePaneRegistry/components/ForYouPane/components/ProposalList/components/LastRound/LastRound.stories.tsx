import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import type { RoundSummary } from "../../../../hooks/useProposals";
import { LastRound } from "./LastRound";

const ROUND: RoundSummary = {
	finishedAt: new Date(2026, 11, 14, 6, 24).getTime(),
	sources: [
		{ name: "Questions from shops", read: true, problem: null },
		{ name: "Counts", read: true, problem: null },
		{ name: "Earlier decisions", read: true, problem: null },
	],
	proposals: 3,
	skipped: 0,
	usagePercent: 3,
	decisions: { decided: 9, workable: 7, planned: 4 },
};

const open: Story["play"] = async ({ canvasElement }) => {
	await userEvent.click(within(canvasElement).getByText(/Last round/));
};

const meta = {
	component: LastRound,
	args: { round: ROUND, openCount: 2 },
	decorators: [
		(Story) => (
			<div className="flex max-w-[900px] text-xs text-muted-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof LastRound>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Closed: Story = {};

export const Complete: Story = {
	play: async (context) => {
		await open(context);
		const canvas = within(context.canvasElement);
		await expect(
			canvas.getByText("Workable in the last four rounds: 7 of 9"),
		).toBeVisible();
		await expect(canvas.getByText("Became a plan: 4")).toBeVisible();
	},
};

export const SourceMissing: Story = {
	args: {
		round: {
			...ROUND,
			sources: [
				...ROUND.sources.slice(1),
				{ name: "Questions from shops", read: false, problem: "No answer" },
			],
			skipped: 2,
		},
	},
	play: async (context) => {
		await expect(
			within(context.canvasElement).getByText(/1 of 3 sources was missing/),
		).toBeVisible();
		await open(context);
		await expect(
			within(context.canvasElement).getByText(
				"Questions from shops: No answer",
			),
		).toBeVisible();
	},
};

export const NothingDecidedYet: Story = {
	args: {
		round: { ...ROUND, proposals: 0, usagePercent: null, decisions: null },
		openCount: 0,
	},
	play: open,
};

export const Narrow: Story = {
	...SourceMissing,
	decorators: [
		(Story) => (
			<div className="flex w-[320px] text-xs text-muted-foreground">
				<Story />
			</div>
		),
	],
};
