import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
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
	PAYMENT_MOCK_UP,
	SEARCH_PLAN,
	SESSION_ROWS,
} from "../../fixtures";
import {
	buildForYouModel,
	type ForYouModel,
} from "../../utils/buildForYouModel";
import { planStatus } from "../../utils/planStatus";
import { ActionRow } from "../ActionRow";
import { CheckQueue } from "../CheckQueue";
import { ALLOWED_STATUS, FULL_QUEUE, QUEUE_NOW } from "../CheckQueue/fixtures";
import { MockUpRow } from "../MockUpRow";
import {
	HOST_PROJECT,
	NOOP_PLANNER_CONTROLS,
	READ_ONLY_BOARD,
	SILENT_BOARD,
} from "../PlannerTab/fixtures";
import type { PlanTableEntry } from "../PlanTable";
import { QuestionRow } from "../QuestionRow";
import { ForYouView } from "./ForYouView";

const MODEL = buildForYouModel(
	[INVOICE_PLAN, CALENDAR_PLAN, SEARCH_PLAN, NOTES_PLAN, FINISHED_PLAN],
	[MAIL_KEY_ACTION, DNS_ACTION],
	[PAYMENT_MOCK_UP, CALENDAR_QUESTIONS],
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

const CHECKS_WITHOUT_QUEUE = {
	count: null,
	content: (
		<CheckQueue
			pullRequests={[]}
			causes={[]}
			status={{ state: "none" }}
			reading={undefined}
			readError={null}
			now={QUEUE_NOW}
			pending={null}
			onAllow={async () => {}}
			onRetry={() => {}}
			onChange={() => {}}
			onOpenLog={() => {}}
		/>
	),
};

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
		projectId: HOST_PROJECT,
		planner: {
			board: { kind: "ready", data: READ_ONLY_BOARD },
			controls: NOOP_PLANNER_CONTROLS,
		},
		model: MODEL,
		loaded: { mockUps: true, actions: true },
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
		checks: CHECKS_WITHOUT_QUEUE,
		onStateChange: fn(),
		view: "planner",
		onOpenPlan: fn(),
		actions: NOOP_SESSION_ACTIONS,
		renderAction: (action, meta, row) => (
			<ActionRow
				action={action}
				now={NOW}
				meta={meta}
				chip={row.chip}
				open={row.open}
				onToggle={row.onToggle}
				busy={false}
				onDone={() => {}}
				onCancel={() => {}}
				onReadyNow={() => {}}
				onOpenSource={() => {}}
			/>
		),
		renderMockUp: (set, meta, row) => (
			<MockUpRow
				set={set}
				sessionName="invoice-reminders"
				now={NOW}
				meta={meta}
				chip={row.chip}
				open={row.open}
				onToggle={row.onToggle}
				onSend={() => {}}
				onChooseAgain={() => {}}
				onOpenLink={() => {}}
				onOpenSession={() => {}}
				onWithdraw={async () => {}}
			/>
		),
		renderQuestions: (set, meta, row) => (
			<QuestionRow
				set={set}
				sessionName="calendar-sync"
				failed={false}
				meta={meta}
				chip={row.chip}
				open={row.open}
				onToggle={row.onToggle}
				onSend={() => {}}
				onOpenLink={() => {}}
			/>
		),
		voormanRound: {
			at: NOW - 10 * 60_000,
			nextAt: NOW + 20 * 60_000,
		},
		onWithdraw: async () => {},
	},
} satisfies Meta<typeof ForYouView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const MockUps: Story = {
	args: { view: "mockups" },
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText("1 mock-up and 2 actions wait on you."),
		).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Open the mock-up" }),
		).toBeVisible();
		await userEvent.click(canvas.getByRole("tab", { name: /Actions/ }));
		await expect(args.onStateChange).toHaveBeenCalledWith({ view: "actions" });
	},
};

export const Actions: Story = {
	args: { view: "actions" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText(MAIL_KEY_ACTION.title)).toBeVisible();
		await expect(
			canvas.queryByRole("button", { name: "Open the mock-up" }),
		).toBeNull();
	},
};

export const Planner: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByRole("tab", { name: /Planner/ })).toHaveAttribute(
			"aria-selected",
			"true",
		);
		await expect(canvas.getByText("Running now · 0")).toBeVisible();
		await expect(canvas.getByText("Next · 2")).toBeVisible();
		await expect(canvas.getByText(/1 phase can start\./)).toBeVisible();
		await expect(canvas.queryByRole("img", { name: /wrong/ })).toBeNull();
		await userEvent.click(canvas.getByRole("tab", { name: /Plans/ }));
		await expect(args.onStateChange).toHaveBeenCalledWith({ view: "plans" });
	},
};

export const PlannerStandsStill: Story = {
	args: {
		planner: {
			board: { kind: "ready", data: SILENT_BOARD },
			controls: NOOP_PLANNER_CONTROLS,
		},
	},
	play: async ({ canvasElement }) => {
		const tab = within(canvasElement).getByRole("tab", { name: /Planner/ });
		await expect(
			within(tab).getByRole("img", {
				name: "something is wrong with the planner",
			}),
		).toBeVisible();
	},
};

export const Plans: Story = {
	args: { view: "plans" },
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText(/Last round/)).toBeVisible();
		await expect(canvas.queryByText(MAIL_KEY_ACTION.title)).toBeNull();
		await userEvent.click(canvas.getByRole("tab", { name: /Sessions/ }));
		await expect(args.onStateChange).toHaveBeenCalledWith({ view: "sessions" });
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

const CALM = buildForYouModel([SEARCH_PLAN, NOTES_PLAN], [], []);

export const NothingWaits: Story = {
	args: { model: CALM, planEntries: entriesOf(CALM), rows: [] },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Nothing waits on you.")).toBeVisible();
		await expect(
			canvas.getByRole("tab", { name: /Mock-ups/ }),
		).toHaveTextContent("0");
	},
};

export const Narrow: Story = {
	decorators: [
		(Story) => (
			<div className="@container w-[560px] bg-background p-5 text-[13px]">
				<Story />
			</div>
		),
	],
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

const CHECKS = {
	count: 6,
	content: (
		<CheckQueue
			pullRequests={[]}
			causes={[]}
			status={ALLOWED_STATUS}
			reading={FULL_QUEUE}
			readError={null}
			now={QUEUE_NOW}
			pending={null}
			onAllow={async () => {}}
			onRetry={() => {}}
			onChange={() => {}}
			onOpenLog={() => {}}
		/>
	),
};

export const ChecksWithWarnings: Story = {
	args: {
		view: "checks",
		checks: CHECKS,
		checkWarnings: [
			{
				kind: "unreachable",
				computerId: "home-laptop",
				name: "Laptop at home",
				since: QUEUE_NOW - 14 * 60_000,
			},
			{ kind: "dev-red", commit: "fedcba9876543", since: null },
		],
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByRole("tab", { name: /Checks/ })).toHaveAttribute(
			"aria-selected",
			"true",
		);
		await expect(canvas.getByRole("tab", { name: /Checks/ })).toHaveTextContent(
			"6",
		);
		await expect(
			canvas.getByRole("article", { name: "Build server" }),
		).toBeVisible();
		await expect(canvas.getByText(/has not answered since/)).toBeVisible();
		await expect(canvas.getByText(/dev is red at fedcba9876/)).toBeVisible();
		await expect(
			within(canvas.getByRole("tab", { name: /Checks/ })).getByRole("img", {
				name: "a test computer needs attention",
			}),
		).toBeVisible();
	},
};

export const ChecksTabWithoutQueue: Story = {
	args: { view: "checks" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByRole("tab", { name: /Checks/ })).toHaveAttribute(
			"aria-selected",
			"true",
		);
		await expect(
			canvas.getByText(/This project has no check queue/),
		).toBeVisible();
	},
};

export const ReportTabUnread: Story = {
	args: {
		view: "report",
		report: {
			unread: true,
			content: <p>Morning report 10 March</p>,
		},
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const tab = canvas.getByRole("tab", { name: /Report/ });
		await expect(tab).toHaveAttribute("aria-selected", "true");
		await expect(within(tab).getByRole("img", { name: "new" })).toBeVisible();
		await expect(canvas.getByText("Morning report 10 March")).toBeVisible();
	},
};

export const ReportTabWithoutReport: Story = {
	args: { view: "report" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.queryByRole("tab", { name: /Report/ })).toBeNull();
		await expect(canvas.getByRole("tab", { name: /Planner/ })).toHaveAttribute(
			"aria-selected",
			"true",
		);
	},
};
