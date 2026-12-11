import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { CALENDAR_QUESTIONS, NOW } from "../ForYouPane/fixtures";
import { QuestionCard } from "./QuestionCard";

const meta = {
	component: QuestionCard,
	decorators: [
		(Story) => (
			<div className="w-[520px] bg-background p-6">
				<Story />
			</div>
		),
	],
	args: {
		set: CALENDAR_QUESTIONS,
		sessionName: "agenda-sync",
		context: "Agenda koppelen · 2/4",
		failed: false,
		now: NOW,
		onSend: fn(),
		onDismiss: fn(async () => {}),
	},
} satisfies Meta<typeof QuestionCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Open: Story = {};

export const WithoutDismiss: Story = { args: { onDismiss: undefined } };

export const DismissAfterConfirm: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: "No longer needed" }),
		);
		await expect(
			canvas.getByText("Sure? The session hears nothing of it."),
		).toBeVisible();
		await expect(args.onDismiss).not.toHaveBeenCalled();
		await userEvent.click(canvas.getByRole("button", { name: "Withdraw" }));
		await expect(args.onDismiss).toHaveBeenCalledTimes(1);
		await expect(args.onSend).not.toHaveBeenCalled();
	},
};

export const KeepAfterAsking: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: "No longer needed" }),
		);
		await userEvent.click(canvas.getByRole("button", { name: "Keep" }));
		await expect(
			canvas.getByRole("button", { name: "No longer needed" }),
		).toBeVisible();
		await expect(args.onDismiss).not.toHaveBeenCalled();
	},
};
