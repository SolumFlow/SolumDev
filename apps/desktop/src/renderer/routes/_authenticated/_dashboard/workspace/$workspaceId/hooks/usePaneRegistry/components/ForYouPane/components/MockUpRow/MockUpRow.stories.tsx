import type { Meta, StoryObj } from "@storybook/react-vite";
import { useQuestionDraftsStore } from "renderer/routes/_authenticated/_dashboard/stores/questionDraftsStore";
import { expect, fn, userEvent, within } from "storybook/test";
import { NOW, PAYMENT_MOCK_UP } from "../../fixtures";
import { MockUpRow } from "./MockUpRow";

const [QUESTION] = PAYMENT_MOCK_UP.questions;
if (!QUESTION) throw new Error("The mock-up needs a question");
const LINK = "https://app.example.com/page/partial-payment";

const meta = {
	component: MockUpRow,
	decorators: [
		(Story) => (
			<div className="@container w-[900px] overflow-hidden rounded-xl border bg-card text-[13px]">
				<Story />
			</div>
		),
	],
	args: {
		set: PAYMENT_MOCK_UP,
		sessionName: "invoice-reminders",
		now: NOW,
		meta: <span>invoice-reminders · phase 4 · 4 minutes ago</span>,
		chip: <span>invoice-reminders</span>,
		open: true,
		onToggle: fn(),
		onSend: fn(),
		onChooseAgain: fn(),
		onOpenLink: fn(),
		onOpenSession: fn(),
		onWithdraw: fn(async () => {}),
	},
	beforeEach: () => {
		useQuestionDraftsStore.getState().clear(PAYMENT_MOCK_UP.id);
	},
} satisfies Meta<typeof MockUpRow>;

export default meta;
type Story = StoryObj<typeof meta>;

const noAnswers = async (canvasElement: HTMLElement) =>
	expect(
		within(canvasElement).queryByRole("group", { name: "Answers" }),
	).toBeNull();

export const Open: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("button", { name: /^Invoice with a partial payment/ }),
		).toHaveAttribute("aria-expanded", "true");
		await expect(canvas.queryByText(/app\.example\.com/)).toBeNull();
		await userEvent.click(
			canvas.getByRole("button", { name: "Open the mock-up" }),
		);
		await expect(args.onOpenLink).toHaveBeenCalledWith(
			expect.objectContaining({ url: LINK }),
		);
		await userEvent.click(
			canvas.getByRole("button", { name: "Go to the session" }),
		);
		await expect(args.onOpenSession).toHaveBeenCalled();
		await userEvent.click(
			canvas.getByRole("button", { name: /^1?\s*Build it/ }),
		);
		await expect(args.onSend).toHaveBeenCalledWith(["Build it"]);
	},
};

export const Closed: Story = {
	args: { open: false },
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: /^Open the mock-up: Invoice/ }),
		);
		await expect(args.onOpenLink).toHaveBeenCalled();
		await expect(args.onToggle).not.toHaveBeenCalled();
		await userEvent.click(canvas.getByRole("button", { expanded: false }));
		await expect(args.onToggle).toHaveBeenCalledTimes(1);
	},
};

export const AnswerWithAKey: Story = {
	play: async ({ canvasElement, args }) => {
		within(canvasElement).getByRole("button", { expanded: true }).focus();
		await userEvent.keyboard("2");
		await expect(args.onSend).toHaveBeenCalledWith(["Change it"]);
	},
};

export const WindowClosedInTheSession: Story = {
	args: { set: { ...PAYMENT_MOCK_UP, dialog: "dismissed", dismissedAt: NOW } },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText(/The window in the session is closed/),
		).toBeVisible();
		await expect(canvas.getByRole("group", { name: "Answers" })).toBeVisible();
	},
};

export const OnlyInTheSession: Story = {
	args: { set: { ...PAYMENT_MOCK_UP, dialog: "session-only" } },
	play: async ({ canvasElement, args }) => {
		await noAnswers(canvasElement);
		await userEvent.click(
			within(canvasElement).getByRole("button", {
				name: "Answer in the session",
			}),
		);
		await expect(args.onOpenSession).toHaveBeenCalled();
	},
};

export const SessionStopped: Story = {
	args: { set: { ...PAYMENT_MOCK_UP, sessionActive: false } },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await noAnswers(canvasElement);
		await expect(canvas.getByText(/This session has stopped/)).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Open the session" }),
		).toBeVisible();
	},
};

export const AnswerDidNotArrive: Story = {
	args: {
		undelivered: {
			setId: PAYMENT_MOCK_UP.id,
			workspaceId: PAYMENT_MOCK_UP.workspaceId,
			headers: ["Mock-up"],
			answers: ["Build it"],
			status: "failed",
			message: "The host service does not answer",
		},
	},
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await noAnswers(canvasElement);
		await expect(
			canvas.getByText(/Your answer “Build it” did not reach the session/),
		).toBeVisible();
		await userEvent.click(canvas.getByRole("button", { name: "Send again" }));
		await expect(args.onSend).toHaveBeenCalledWith(["Build it"]);
		await userEvent.click(canvas.getByRole("button", { name: "Choose again" }));
		await expect(args.onChooseAgain).toHaveBeenCalled();
	},
};

export const SessionGoneAtTheLastMoment: Story = {
	args: {
		undelivered: {
			setId: PAYMENT_MOCK_UP.id,
			workspaceId: PAYMENT_MOCK_UP.workspaceId,
			headers: ["Mock-up"],
			answers: ["Build it"],
			status: "session-gone",
			message: "The session does not take messages",
		},
	},
	play: async ({ canvasElement }) => {
		await noAnswers(canvasElement);
		await expect(
			within(canvasElement).getByRole("button", { name: "Send again" }),
		).toBeVisible();
	},
};

export const WithoutALink: Story = {
	args: {
		set: {
			...PAYMENT_MOCK_UP,
			questions: [
				{ ...QUESTION, question: "Is the sketch above good to build?" },
			],
		},
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await noAnswers(canvasElement);
		await expect(canvas.getByText("This mock-up has no link.")).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Look in the session" }),
		).toBeVisible();
		await expect(
			canvas.queryByRole("button", { name: "Open the mock-up" }),
		).toBeNull();
	},
};

export const TwoQuestions: Story = {
	args: {
		set: {
			...PAYMENT_MOCK_UP,
			questions: [
				QUESTION,
				{
					header: "Order",
					question: "Which amount comes first?",
					options: [{ label: "The open amount" }, { label: "The paid part" }],
				},
			],
		},
	},
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Question 1 of 2")).toBeVisible();
		await userEvent.click(
			canvas.getByRole("button", { name: /^1?\s*Build it/ }),
		);
		await expect(canvas.getByText("Question 2 of 2")).toBeVisible();
		await expect(canvas.getByText("Which amount comes first?")).toBeVisible();
		await userEvent.click(
			canvas.getByRole("button", { name: /The open amount/ }),
		);
		await userEvent.click(canvas.getByRole("button", { name: "Send" }));
		await expect(args.onSend).toHaveBeenCalledWith([
			"Build it",
			"The open amount",
		]);
	},
};

export const WithdrawAsksForConfirmation: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: "No longer needed" }),
		);
		await expect(args.onWithdraw).not.toHaveBeenCalled();
		await userEvent.click(canvas.getByRole("button", { name: "Withdraw" }));
		await expect(args.onWithdraw).toHaveBeenCalled();
	},
};

export const Narrow: Story = {
	decorators: [
		(Story) => (
			<div className="@container w-[420px] overflow-hidden rounded-xl border bg-card text-[13px]">
				<Story />
			</div>
		),
	],
};

export const NarrowClosed: Story = { ...Narrow, args: { open: false } };
