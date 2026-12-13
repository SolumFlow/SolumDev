import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import {
	CALENDAR_PLAN,
	CALENDAR_QUESTIONS,
	DNS_ACTION,
	FINISHED_PLAN,
	INVOICE_PLAN,
	MAIL_KEY_ACTION,
	NOOP_PLAN_COMMANDS,
	NOTES_PLAN,
	NOW,
	QUIET_PLANS,
	SEARCH_PLAN,
	SESSION_ROWS,
} from "../../fixtures";
import { buildForYouModel } from "../../utils/buildForYouModel";
import { planStatus } from "../../utils/planStatus";
import { PlanTable } from "./PlanTable";
import type { PlanTableEntry } from "./types";

const RUNNING_PLAN = QUIET_PLANS[0];
if (!RUNNING_PLAN) throw new Error("The fixtures have no quiet plan");
const STUCK_PLAN = QUIET_PLANS[1];
if (!STUCK_PLAN) throw new Error("The fixtures have no second quiet plan");
const CHECK_PLAN = QUIET_PLANS[2];
if (!CHECK_PLAN) throw new Error("The fixtures have no third quiet plan");
const INVOICE_ROW = SESSION_ROWS.find(
	(row) => row.workspaceId === "ws-invoices",
);
if (!INVOICE_ROW) throw new Error("The fixtures have no invoice session");

const ROWS = [
	...SESSION_ROWS,
	{
		...SESSION_ROWS[0],
		workspaceId: "ws-running",
		name: "export-csv",
		agentStatus: "working" as const,
		waitingOn: { kind: "working" as const },
		checks: [],
		activity: {
			unreadable: false as const,
			plan: RUNNING_PLAN.title,
			phase: { current: 2, total: 3 },
			step: "Write the CSV columns",
			needs: null,
			isVoorman: false,
			updatedAt: new Date(NOW - 60_000).toISOString(),
			staleForMs: null,
		},
	},
	{
		...INVOICE_ROW,
		workspaceId: "ws-check",
		name: "bulk-edit",
		activity: {
			unreadable: false as const,
			plan: CHECK_PLAN.title,
			phase: { current: 2, total: 4 },
			step: "Wait for the e2e run",
			needs: null,
			isVoorman: false,
			updatedAt: new Date(NOW - 60_000).toISOString(),
			staleForMs: null,
		},
	},
] as typeof SESSION_ROWS;

const MODEL = buildForYouModel(
	[
		INVOICE_PLAN,
		CALENDAR_PLAN,
		{
			...RUNNING_PLAN,
			sessions: [
				{ workspaceId: "ws-running", name: "export-csv", statusFile: true },
			],
		},
		STUCK_PLAN,
		{
			...CHECK_PLAN,
			sessions: [
				{ workspaceId: "ws-check", name: "bulk-edit", statusFile: true },
			],
		},
		FINISHED_PLAN,
		SEARCH_PLAN,
		NOTES_PLAN,
	],
	[MAIL_KEY_ACTION, DNS_ACTION],
	[CALENDAR_QUESTIONS],
);

const MARKED = new Set([NOTES_PLAN.key]);

const LONG_TITLE =
	"Sending an estimate: the right amount, WhatsApp that arrives and the contact people of the company";

const ENTRIES: PlanTableEntry[] = MODEL.plans.map((plan) => ({
	model:
		plan.plan.key === FINISHED_PLAN.key
			? { ...plan, plan: { ...plan.plan, title: LONG_TITLE } }
			: plan,
	marked: MARKED.has(plan.plan.key),
	status: planStatus(plan, ROWS, MARKED.has(plan.plan.key), NOW),
}));

function StatefulTable({
	grouping,
}: {
	grouping: "status" | "where" | "none";
}) {
	return (
		<PlanTable
			entries={ENTRIES}
			sort={undefined}
			grouping={grouping}
			now={NOW}
			commands={NOOP_PLAN_COMMANDS}
			onOpenPlan={() => {}}
		/>
	);
}

const meta = {
	component: StatefulTable,
	decorators: [
		(Story) => (
			<div className="@container w-[1040px] bg-background p-6 text-[13px]">
				<Story />
			</div>
		),
	],
	args: { grouping: "status" },
} satisfies Meta<typeof StatefulTable>;

export default meta;
type Story = StoryObj<typeof meta>;

export const EveryStatus: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		for (const label of [
			"Waiting on you",
			"Check",
			"Running",
			"Stalled",
			"Done, not cleaned up",
			"Not started",
		]) {
			await expect(
				canvas.getAllByText(label, { exact: true }).length,
			).toBeGreaterThan(0);
		}
		await expect(canvas.queryByText(NOTES_PLAN.title)).toBeNull();
		await userEvent.click(canvas.getByRole("button", { name: /^Done · 1/ }));
		await expect(canvas.getByText(NOTES_PLAN.title)).toBeVisible();
	},
};

const rowOf = (element: Element) => element.closest('[class*="group/row"]');

/** A long plan name wraps to two lines and stays inside its row. */
export const LongPlanName: Story = {
	play: async ({ canvasElement }) => {
		const title = within(canvasElement).getByTitle(LONG_TITLE);
		const row = rowOf(title);
		if (!row) throw new Error("no row for the long plan");
		await expect(title.getBoundingClientRect().right).toBeLessThanOrEqual(
			row.getBoundingClientRect().right,
		);
		await expect(title.getBoundingClientRect().width).toBeGreaterThan(150);
	},
};

/** A long status label in Indonesian stays inside its cell. */
export const StatusStaysInItsCell: Story = {
	globals: { locale: "id" },
	play: async ({ canvasElement }) => {
		const labels = within(canvasElement).getAllByText(
			"Selesai, belum dibersihkan",
		);
		await expect(labels.length).toBeGreaterThan(0);
		for (const label of labels) {
			const chip = label.parentElement as HTMLElement;
			const cell = chip.parentElement as HTMLElement;
			await expect(chip.getBoundingClientRect().right).toBeLessThanOrEqual(
				cell.getBoundingClientRect().right + 1,
			);
		}
	},
};

export const ByBranch: Story = {
	args: { grouping: "where" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		for (const label of ["own branch", "dev", "main"]) {
			await expect(
				canvas.getAllByText(label, { exact: true }).length,
			).toBeGreaterThan(1);
		}
	},
};

/** A narrow pane keeps the plan name readable and every chip inside its row. */
export const Narrow: Story = {
	decorators: [
		(Story) => (
			<div className="@container w-[440px] bg-background p-4 text-[13px]">
				<Story />
			</div>
		),
	],
	play: async ({ canvasElement }) => {
		const titles = [...canvasElement.querySelectorAll("button > span[title]")];
		await expect(titles.length).toBeGreaterThan(0);
		for (const title of titles) {
			const row = rowOf(title);
			if (!row) throw new Error("a plan title without a row");
			const right = row.getBoundingClientRect().right;
			await expect(title.getBoundingClientRect().width).toBeGreaterThan(150);
			for (const box of row.querySelectorAll("span")) {
				await expect(box.getBoundingClientRect().right).toBeLessThanOrEqual(
					right + 1,
				);
			}
		}
	},
};
