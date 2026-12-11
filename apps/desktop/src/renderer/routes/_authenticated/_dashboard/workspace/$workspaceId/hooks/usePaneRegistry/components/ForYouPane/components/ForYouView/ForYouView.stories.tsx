import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { QuestionCard } from "../../../QuestionCard";
import {
	CALENDAR_PLAN,
	CALENDAR_QUESTIONS,
	DNS_ACTION,
	FINISHED_PLAN,
	INVOICE_PLAN,
	MAIL_KEY_ACTION,
	NOOP_SESSION_ACTIONS,
	NOTES_PLAN,
	NOW,
	SEARCH_PLAN,
	SESSION_ROWS,
} from "../../fixtures";
import { buildForYouModel } from "../../utils/buildForYouModel";
import { ActionCard } from "../ActionCard";
import { ForYouView } from "./ForYouView";

const MODEL = buildForYouModel(
	[INVOICE_PLAN, CALENDAR_PLAN, SEARCH_PLAN, NOTES_PLAN, FINISHED_PLAN],
	[MAIL_KEY_ACTION, DNS_ACTION],
	[CALENDAR_QUESTIONS],
);

const meta = {
	component: ForYouView,
	decorators: [
		(Story) => (
			<div className="@container w-[1180px] bg-background p-5 text-[13px]">
				<Story />
			</div>
		),
	],
	args: {
		projectName: "Billing app",
		model: MODEL,
		rows: SESSION_ROWS,
		statusState: "ready",
		plansState: "ready",
		asOf: { ref: "origin/dev", fetchedAt: NOW - 4 * 60 * 1000 },
		now: NOW,
		workspaceNames: new Map(
			SESSION_ROWS.map((row) => [row.workspaceId, row.name]),
		),
		view: "plans",
		onViewChange: fn(),
		onOpenPlan: fn(),
		actions: NOOP_SESSION_ACTIONS,
		renderAction: (action) => <ActionCard action={action} now={NOW} />,
		renderQuestions: (set) => (
			<QuestionCard
				set={set}
				sessionName="calendar-sync"
				context={null}
				failed={false}
				now={NOW}
				onSend={() => {}}
			/>
		),
		onWithdraw: async () => {},
	},
} satisfies Meta<typeof ForYouView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Plans: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		const question = CALENDAR_QUESTIONS.questions[0]?.question ?? "";
		await expect(canvas.getAllByText(question)).toHaveLength(1);
		await expect(canvas.getAllByText(MAIL_KEY_ACTION.title).length).toBe(1);
		await userEvent.click(canvas.getByRole("tab", { name: /Sessions/ }));
		await expect(args.onViewChange).toHaveBeenCalledWith("sessions");
	},
};

export const Sessions: Story = {
	args: { view: "sessions" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByRole("tab", { name: /Sessions/ })).toHaveAttribute(
			"aria-selected",
			"true",
		);
		await expect(canvas.getByText("invoice-reminders")).toBeVisible();
	},
};

export const NothingWaits: Story = {
	args: {
		model: buildForYouModel([SEARCH_PLAN, NOTES_PLAN], [], []),
		rows: [],
	},
};

export const HostDown: Story = {
	args: {
		statusState: "unavailable",
		plansState: "unavailable",
		model: buildForYouModel([], [MAIL_KEY_ACTION], []),
		asOf: null,
	},
};
