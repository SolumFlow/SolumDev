import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { AnswerNotice } from "./AnswerNotice";

const ENTRY = {
	setId: "questions-calendar",
	workspaceId: "ws-calendar",
	headers: ["Shared calendars"],
	answers: ["Under the owner"],
};

const meta = {
	component: AnswerNotice,
	decorators: [
		(Story) => (
			<div className="w-[900px] bg-background p-5 text-[13px]">
				<Story />
			</div>
		),
	],
	args: {
		entry: { ...ENTRY, status: "pending" },
		sessionName: "calendar-sync",
		onUndo: fn(),
		onDismiss: fn(),
		onWithdraw: fn(),
		onRetry: fn(),
	},
} satisfies Meta<typeof AnswerNotice>;

export default meta;
type Story = StoryObj<typeof meta>;

export const CanStillBeTakenBack: Story = {};

export const Sent: Story = { args: { entry: { ...ENTRY, status: "sent" } } };

export const SentToTheForeman: Story = {
	args: { entry: { ...ENTRY, status: "sent", to: "voorman" } },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText(/The foreman got the questions/),
		).toBeVisible();
	},
};

export const SendingFailed: Story = {
	args: {
		entry: {
			...ENTRY,
			status: "failed",
			message: "The host service does not answer",
		},
	},
	play: async ({ canvasElement, args }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Try again" }),
		);
		await expect(args.onRetry).toHaveBeenCalled();
	},
};

export const OnlyInTheSession: Story = {
	args: { entry: { ...ENTRY, status: "session-only", message: "" } },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText(
				/only take this answer in its own window/,
			),
		).toBeVisible();
	},
};

export const SessionHasStopped: Story = {
	args: {
		entry: {
			...ENTRY,
			status: "session-gone",
			message: "The terminal is closed",
		},
	},
	play: async ({ canvasElement, args }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", {
				name: "Back to the questions",
			}),
		);
		await expect(args.onDismiss).toHaveBeenCalled();
	},
};
