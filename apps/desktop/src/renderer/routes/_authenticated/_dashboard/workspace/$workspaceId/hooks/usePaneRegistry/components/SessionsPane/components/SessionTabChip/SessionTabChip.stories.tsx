import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { SessionTabChip } from "./SessionTabChip";

const meta = {
	component: SessionTabChip,
	decorators: [
		(Story) => (
			<div className="bg-card p-6">
				<Story />
			</div>
		),
	],
	args: {
		name: "Plate · phase 13",
		look: { color: "teal", emoji: "🧪", closed: false },
	},
} satisfies Meta<typeof SessionTabChip>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Plain: Story = {};

export const Working: Story = { args: { working: true } };

export const WithoutColour: Story = {
	args: { look: { closed: false } },
};

export const TerminalClosed: Story = {
	args: { look: { color: "teal", emoji: "🧪", closed: true } },
};

export const AsChoice: Story = {
	args: { onSelect: fn(), selected: true },
	play: async ({ canvasElement, args }) => {
		const button = within(canvasElement).getByRole("button");
		await expect(button).toHaveAttribute("aria-pressed", "true");
		await userEvent.click(button);
		await expect(args.onSelect).toHaveBeenCalled();
	},
};

export const ChoiceDisabled: Story = {
	args: { onSelect: fn(), disabled: true },
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByRole("button")).toBeDisabled();
	},
};
