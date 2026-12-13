import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { CALENDAR_QUESTIONS, REMINDER_QUESTIONS } from "../../fixtures";
import { QuestionRow } from "./QuestionRow";

const MULTI = {
	...CALENDAR_QUESTIONS,
	questions: [
		...CALENDAR_QUESTIONS.questions,
		{
			header: "Time zone",
			question: "Which time zone do all-day events use?",
			why: "An all-day event has no time, so the zone decides on which day it lands.",
			options: [{ label: "The calendar's" }, { label: "Yours" }],
		},
	],
};

const meta = {
	component: QuestionRow,
	decorators: [
		(Story) => (
			<div className="@container w-[900px] overflow-hidden rounded-xl border bg-card text-[13px]">
				<Story />
			</div>
		),
	],
	args: {
		set: CALENDAR_QUESTIONS,
		sessionName: "calendar-sync",
		failed: false,
		meta: <span>calendar-sync · phase 6 · 14:20</span>,
		open: true,
		onToggle: fn(),
		onSend: fn(),
		onDismiss: async () => {},
	},
} satisfies Meta<typeof QuestionRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OneClickAnswers: Story = {
	play: async ({ canvasElement, args }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: /^Under the owner/ }),
		);
		await expect(args.onSend).toHaveBeenCalledWith(["Under the owner"]);
	},
};

export const LongTextWithFourExplainedAnswers: Story = {
	args: { set: REMINDER_QUESTIONS, sessionName: "invoice-reminders" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const answers = within(canvas.getByRole("group", { name: "Answers" }));
		await expect(
			answers.getByRole("button", {
				name: /^After seven more days\s*Recommended\s*A second mail on day 14/,
			}),
		).toBeVisible();
		await expect(answers.getAllByRole("button")).toHaveLength(5);
	},
};

export const Closed: Story = {
	args: { open: false, chip: <span>calendar-sync</span> },
	play: async ({ canvasElement, args }) => {
		const head = within(canvasElement).getByRole("button", {
			name: /Shared calendars/,
		});
		await expect(head).toHaveAttribute("aria-expanded", "false");
		await expect(head).toHaveTextContent("2 answers");
		await userEvent.click(head);
		await expect(args.onToggle).toHaveBeenCalled();
	},
};

export const AnswerWithAKey: Story = {
	play: async ({ canvasElement, args }) => {
		const head = within(canvasElement).getByRole("button", {
			name: /Shared calendars/,
		});
		head.focus();
		await userEvent.keyboard("2");
		await expect(args.onSend).toHaveBeenCalledWith(["Under you"]);
	},
};

export const KeysDoNothingWhileClosed: Story = {
	args: { open: false },
	play: async ({ canvasElement, args }) => {
		within(canvasElement)
			.getByRole("button", { name: /Shared calendars/ })
			.focus();
		await userEvent.keyboard("1");
		await expect(args.onSend).not.toHaveBeenCalled();
	},
};

export const OwnAnswer: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: /^Something else/ }),
		);
		const field = canvas.getByLabelText("Own answer");
		await expect(field).toHaveFocus();
		await userEvent.type(field, "Both");
		await userEvent.click(canvas.getByRole("button", { name: "Send" }));
		await expect(args.onSend).toHaveBeenCalledWith(["Both"]);
	},
};

export const SeveralQuestionsThenSend: Story = {
	args: { set: MULTI },
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: /^Under you/ }));
		await expect(canvas.getByText("Question 2 of 2")).toBeVisible();
		await userEvent.click(canvas.getByRole("button", { name: /^Yours/ }));
		await expect(canvas.getByText("Ready to send")).toBeVisible();
		await userEvent.click(canvas.getByRole("button", { name: "Send" }));
		await expect(args.onSend).toHaveBeenCalledWith(["Under you", "Yours"]);
	},
};

export const WithdrawAsksForConfirmation: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: "No longer needed" }),
		);
		await expect(
			canvas.getByRole("button", { name: "Withdraw" }),
		).toBeVisible();
		await userEvent.click(canvas.getByRole("button", { name: "Keep" }));
		await expect(canvas.queryByRole("button", { name: "Withdraw" })).toBeNull();
	},
};

export const SessionFailed: Story = { args: { failed: true } };

export const AlwaysOpenInAPlan: Story = {
	args: { onToggle: undefined },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).queryByRole("button", { name: /Shared calendars/ }),
		).toBeNull();
	},
};

export const Narrow: Story = {
	args: { set: REMINDER_QUESTIONS, sessionName: "invoice-reminders" },
	decorators: [
		(Story) => (
			<div className="@container w-[420px] overflow-hidden rounded-xl border bg-card text-[13px]">
				<Story />
			</div>
		),
	],
};
