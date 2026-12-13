import { msg } from "@lingui/core/macro";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { RecentChanges } from "./RecentChanges";

const NOW = Date.parse("2026-12-11T18:00:00Z");

const CHANGES = [
	{
		key: "a",
		at: NOW - 20_000,
		tone: "busy" as const,
		message: msg({ message: "rule-table started phase 4 · Wrap-up" }),
	},
	{
		key: "b",
		at: NOW - 90_000,
		tone: "ok" as const,
		message: msg({ message: "Check e2e passed in search-index" }),
	},
	{
		key: "c",
		at: NOW - 300_000,
		tone: "you" as const,
		message: msg({ message: "Question from invoice-export" }),
	},
	{
		key: "d",
		at: NOW - 420_000,
		tone: "bad" as const,
		message: msg({ message: "Check ci:local failed in notes-sync" }),
	},
	{
		key: "e",
		at: NOW - 600_000,
		tone: "ok" as const,
		message: msg({ message: "Plan Rule table: phase 3 done" }),
	},
	{
		key: "f",
		at: NOW - 900_000,
		message: msg({ message: "price-lists started phase 2" }),
	},
];

const meta = {
	component: RecentChanges,
	decorators: [
		(Story) => (
			<div className="w-[640px] bg-background p-6 text-[13px]">
				<Story />
			</div>
		),
	],
	args: { changes: CHANGES },
} satisfies Meta<typeof RecentChanges>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FirstFive: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText(/Question from invoice-export/),
		).toBeVisible();
		await expect(canvas.queryByText(/price-lists started phase 2/)).toBeNull();
	},
};

export const ShowsAll: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: "All" }));
		await expect(canvas.getByText(/price-lists started phase 2/)).toBeVisible();
		await userEvent.click(canvas.getByRole("button", { name: "Less" }));
		await expect(canvas.queryByText(/price-lists started phase 2/)).toBeNull();
	},
};

export const FewChanges: Story = {
	args: { changes: CHANGES.slice(0, 2) },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).queryByRole("button", { name: "All" }),
		).toBeNull();
	},
};
