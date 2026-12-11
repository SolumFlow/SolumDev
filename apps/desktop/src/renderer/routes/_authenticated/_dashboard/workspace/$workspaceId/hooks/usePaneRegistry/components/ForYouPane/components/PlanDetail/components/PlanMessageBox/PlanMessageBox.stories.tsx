import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { PlanMessageBox } from "./PlanMessageBox";

const meta = {
	component: PlanMessageBox,
	decorators: [
		(Story) => (
			<div className="w-[640px] bg-background p-6 text-[13px]">
				<Story />
			</div>
		),
	],
	args: {
		suggestions: [
			"Continue with phase 6",
			"Put the phases that do not wait on the check to work in parallel now",
			"What holds this plan back?",
		],
		routeText: "Goes to the voorman.",
		onSend: fn(async () => true),
	},
} satisfies Meta<typeof PlanMessageBox>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SendASuggestion: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: /work in parallel now/ }),
		);
		const box = canvas.getByRole("textbox");
		await expect(box).toHaveValue(
			"Put the phases that do not wait on the check to work in parallel now",
		);
		await userEvent.click(canvas.getByRole("button", { name: /Send/ }));
		await expect(args.onSend).toHaveBeenCalledWith(
			"Put the phases that do not wait on the check to work in parallel now",
		);
		await waitFor(() => expect(box).toHaveValue(""));
	},
};
