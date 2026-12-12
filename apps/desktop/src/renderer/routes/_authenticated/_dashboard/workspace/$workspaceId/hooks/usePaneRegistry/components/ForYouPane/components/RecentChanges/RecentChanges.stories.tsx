import { msg } from "@lingui/core/macro";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, userEvent, within } from "storybook/test";
import { RecentChanges } from "./RecentChanges";

const NOW = Date.parse("2026-12-11T18:00:00Z");

const CHANGES = [
	{
		key: "a",
		at: NOW - 20_000,
		message: msg({ message: "rule-table started phase 4 · Wrap-up" }),
	},
	{
		key: "b",
		at: NOW - 90_000,
		message: msg({ message: "Check e2e passed in search-index" }),
	},
	{
		key: "c",
		at: NOW - 300_000,
		message: msg({ message: "Question from invoice-export" }),
	},
];

function Stateful() {
	const [open, setOpen] = useState(true);
	return (
		<RecentChanges
			changes={CHANGES}
			open={open}
			onOpenChange={setOpen}
			now={NOW}
		/>
	);
}

const meta = {
	component: RecentChanges,
	decorators: [
		(Story) => (
			<div className="w-[640px] bg-background p-6 text-[13px]">
				<Story />
			</div>
		),
	],
	args: { changes: CHANGES, open: true, onOpenChange: () => {}, now: NOW },
} satisfies Meta<typeof RecentChanges>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Open: Story = {};

export const Folds: Story = {
	render: () => <Stateful />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText(/Question from invoice-export/),
		).toBeVisible();
		await userEvent.click(
			canvas.getByRole("button", { name: /Just happened/ }),
		);
		await expect(canvas.queryByText(/Question from invoice-export/)).toBeNull();
	},
};
