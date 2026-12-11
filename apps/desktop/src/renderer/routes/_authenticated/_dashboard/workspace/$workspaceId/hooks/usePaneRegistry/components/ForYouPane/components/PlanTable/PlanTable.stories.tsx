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
		RUNNING_PLAN,
		STUCK_PLAN,
		CHECK_PLAN,
		FINISHED_PLAN,
		SEARCH_PLAN,
		NOTES_PLAN,
	],
	[MAIL_KEY_ACTION, DNS_ACTION],
	[CALENDAR_QUESTIONS],
);

const MARKED = new Set([NOTES_PLAN.key]);

const ENTRIES: PlanTableEntry[] = MODEL.plans.map((plan) => ({
	model: plan,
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

export const Narrow: Story = {
	decorators: [
		(Story) => (
			<div className="@container w-[420px] bg-background p-4 text-[13px]">
				<Story />
			</div>
		),
	],
};
