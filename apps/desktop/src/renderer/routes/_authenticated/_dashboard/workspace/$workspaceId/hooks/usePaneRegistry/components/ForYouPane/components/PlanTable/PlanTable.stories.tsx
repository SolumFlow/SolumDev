import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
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
import type { PlanSort } from "../../utils/sortAndGroupPlans";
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
	const [sort, setSort] = useState<PlanSort | undefined>();
	return (
		<PlanTable
			entries={ENTRIES}
			sort={sort}
			grouping={grouping}
			onSortChange={setSort}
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

/** A long plan name wraps to two lines and gets as much room as "What now", which keeps room too. */
export const LongPlanName: Story = {
	play: async ({ canvasElement }) => {
		const title = within(canvasElement).getByTitle(LONG_TITLE);
		const row = title.closest("tr");
		const nextCell = row?.children[4];
		if (!row || !nextCell) throw new Error("no row for the long plan");
		const titleWidth = row.children[0].getBoundingClientRect().width;
		await expect(titleWidth).toBeGreaterThan(200);
		await expect(nextCell.getBoundingClientRect().width).toBeGreaterThan(120);
		await expect(titleWidth).toBeGreaterThanOrEqual(
			nextCell.getBoundingClientRect().width - 1,
		);
	},
};

/** No status chip is cut off, in Indonesian, whose "Done, not cleaned up" is the longest label. */
export const StatusStaysInItsColumn: Story = {
	globals: { locale: "id" },
	play: async ({ canvasElement }) => {
		const cells = [...canvasElement.querySelectorAll("tbody tr")].map(
			(row) => row.children[1] as HTMLElement | undefined,
		);
		await expect(cells.length).toBeGreaterThan(0);
		await expect(
			within(canvasElement).getAllByText("Selesai, belum dibersihkan").length,
		).toBeGreaterThan(0);
		for (const cell of cells) {
			const chip = cell?.firstElementChild as HTMLElement | null;
			if (!cell || !chip) continue;
			for (const box of [chip, ...chip.querySelectorAll("span")]) {
				await expect(box.scrollWidth).toBeLessThanOrEqual(box.clientWidth + 1);
			}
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

export const SortByPlan: Story = {
	args: { grouping: "none" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const titles = () =>
			canvas
				.getAllByRole("row")
				.slice(1)
				.map((row) => row.querySelector("td span")?.textContent ?? "");
		const sorted = [...titles()].sort((a, b) =>
			a.localeCompare(b, undefined, { sensitivity: "base", numeric: true }),
		);
		await userEvent.click(canvas.getByRole("button", { name: "Plan" }));
		await expect(
			canvas.getByRole("columnheader", { name: "Plan" }),
		).toHaveAttribute("aria-sort", "ascending");
		await expect(titles()).toEqual(sorted);
		await userEvent.click(canvas.getByRole("button", { name: "Plan" }));
		await expect(titles()).toEqual([...sorted].reverse());
	},
};

/** A narrow pane keeps the plan name readable and every chip inside its row. */
export const Narrow: Story = {
	decorators: [
		(Story) => (
			<div className="@container w-[340px] bg-background p-4 text-[13px]">
				<Story />
			</div>
		),
	],
	play: async ({ canvasElement }) => {
		const rows = [...canvasElement.querySelectorAll("tbody tr")].filter(
			(row) => row.children.length > 3,
		);
		await expect(rows.length).toBeGreaterThan(0);
		for (const row of rows) {
			const right = row.getBoundingClientRect().right;
			await expect(
				row.children[0].getBoundingClientRect().width,
			).toBeGreaterThan(150);
			for (const chip of row.querySelectorAll("td span")) {
				await expect(chip.getBoundingClientRect().right).toBeLessThanOrEqual(
					right + 1,
				);
			}
		}
	},
};
