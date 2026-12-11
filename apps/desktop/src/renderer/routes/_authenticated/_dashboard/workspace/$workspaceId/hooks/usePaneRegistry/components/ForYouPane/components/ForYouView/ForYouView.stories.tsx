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
	NOOP_PLAN_COMMANDS,
	NOOP_SESSION_ACTIONS,
	NOTES_PLAN,
	NOW,
	SEARCH_PLAN,
	SESSION_ROWS,
} from "../../fixtures";
import {
	buildForYouModel,
	type ForYouModel,
} from "../../utils/buildForYouModel";
import { planStatus } from "../../utils/planStatus";
import { ActionCard } from "../ActionCard";
import type { PlanTableEntry } from "../PlanTable";
import { ForYouView } from "./ForYouView";

const MODEL = buildForYouModel(
	[INVOICE_PLAN, CALENDAR_PLAN, SEARCH_PLAN, NOTES_PLAN, FINISHED_PLAN],
	[MAIL_KEY_ACTION, DNS_ACTION],
	[CALENDAR_QUESTIONS],
);

function entriesOf(
	// biome-ignore lint/suspicious/noExplicitAny: the fixtures mix action and question types
	model: ForYouModel<any, any>,
	marked: string[] = [],
): PlanTableEntry[] {
	return model.plans.map((plan) => ({
		model: plan,
		marked: marked.includes(plan.plan.key),
		status: planStatus(plan, SESSION_ROWS, marked.includes(plan.plan.key), NOW),
	}));
}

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
		planEntries: entriesOf(MODEL, [NOTES_PLAN.key]),
		commands: NOOP_PLAN_COMMANDS,
		rows: SESSION_ROWS,
		statusState: "ready",
		plansState: "ready",
		asOf: { ref: "origin/dev", fetchedAt: NOW - 4 * 60 * 1000 },
		now: NOW,
		workspaceNames: new Map(
			SESSION_ROWS.map((row) => [row.workspaceId, row.name]),
		),
		state: {},
		onStateChange: fn(),
		defaultView: "plans",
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
		await expect(args.onStateChange).toHaveBeenCalledWith({ view: "sessions" });
	},
};

export const Sessions: Story = {
	args: { state: { view: "sessions" } },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByRole("tab", { name: /Sessions/ })).toHaveAttribute(
			"aria-selected",
			"true",
		);
		await expect(canvas.getByText("invoice-reminders")).toBeVisible();
	},
};

const CALM = buildForYouModel([SEARCH_PLAN, NOTES_PLAN], [], []);

export const NothingWaits: Story = {
	args: { model: CALM, planEntries: entriesOf(CALM), rows: [] },
};

export const HostDown: Story = {
	args: {
		statusState: "unavailable",
		plansState: "unavailable",
		model: buildForYouModel([], [MAIL_KEY_ACTION], []),
		planEntries: [],
		asOf: null,
	},
};
