import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import {
	CALENDAR_ACTION,
	CALENDAR_PLAN,
	CALENDAR_QUESTIONS,
	DNS_ACTION,
	INVOICE_PLAN,
	MAIL_KEY_ACTION,
	PUBLISH_ACTION,
	REMINDER_QUESTIONS,
	SEARCH_PLAN,
	SEARCH_QUESTIONS,
} from "../../fixtures";
import { buildForYouModel } from "../../utils/buildForYouModel";
import { ActionRow } from "../ActionRow";
import { QuestionRow } from "../QuestionRow";
import { FirstThis } from "./FirstThis";

const PLANS = [INVOICE_PLAN, CALENDAR_PLAN, SEARCH_PLAN];
const NAMES = new Map([
	["ws-invoices", "invoice-reminders"],
	["ws-calendar", "calendar-sync"],
	["ws-search", "search-index"],
]);

const meta = {
	component: FirstThis,
	decorators: [
		(Story) => (
			<div className="@container w-[900px] bg-background p-5 text-[13px]">
				<Story />
			</div>
		),
	],
	args: {
		model: buildForYouModel(PLANS, [], [CALENDAR_QUESTIONS]),
		workspaceNames: NAMES,
		renderAction: (action, meta, row) => (
			<ActionRow
				action={action}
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
		renderQuestions: (set, meta, row) => (
			<QuestionRow
				set={set}
				sessionName={NAMES.get(set.workspaceId) ?? set.workspaceId}
				failed={false}
				meta={meta}
				chip={row.chip}
				open={row.open}
				onToggle={row.onToggle}
				onSend={() => {}}
				onOpenLink={() => {}}
			/>
		),
		renderSessionChip: (workspaceId) => (
			<span className="rounded-md bg-muted px-1.5 py-0.5 text-[11.5px]">
				{NAMES.get(workspaceId)}
			</span>
		),
		onOpenPlan: fn(),
		onWithdraw: async () => {},
	},
} satisfies Meta<typeof FirstThis>;

export default meta;
type Story = StoryObj<typeof meta>;

const heads = (canvasElement: HTMLElement) =>
	within(canvasElement).getAllByRole("button", { expanded: false });

export const OneQuestionOpensByItself: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("button", { name: /Shared calendars/ }),
		).toHaveAttribute("aria-expanded", "true");
		await expect(canvas.getByText("Keys 1 to 4 answer")).toBeVisible();
	},
};

const SIX = buildForYouModel(
	PLANS,
	[MAIL_KEY_ACTION, DNS_ACTION, CALENDAR_ACTION],
	[CALENDAR_QUESTIONS, REMINDER_QUESTIONS, SEARCH_QUESTIONS],
);

export const SixThingsShowThree: Story = {
	args: { model: SIX },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText(/Waiting on you · 6/)).toBeVisible();
		await expect(heads(canvasElement)).toHaveLength(3);
		await expect(canvas.getByText(/^3 more: /)).toBeVisible();
		await userEvent.click(canvas.getByRole("button", { name: "Show all 6" }));
		await expect(heads(canvasElement)).toHaveLength(6);
	},
};

export const OneRowOpenAtATime: Story = {
	args: { model: SIX },
	play: async ({ canvasElement }) => {
		const [first, second] = heads(canvasElement);
		if (!first || !second) throw new Error("Two closed rows are needed");
		await userEvent.click(first);
		await expect(first).toHaveAttribute("aria-expanded", "true");
		await userEvent.click(second);
		await expect(second).toHaveAttribute("aria-expanded", "true");
		await expect(first).toHaveAttribute("aria-expanded", "false");
	},
};

export const SomeComeLater: Story = {
	args: {
		model: buildForYouModel(PLANS, [PUBLISH_ACTION], [CALENDAR_QUESTIONS]),
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText(/Waiting on you · 1/)).toBeVisible();
		await expect(canvas.getByText(/Comes later · 1/)).toBeVisible();
	},
};

export const OnlyLater: Story = {
	args: { model: buildForYouModel(PLANS, [PUBLISH_ACTION], []) },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Nothing waits on you")).toBeVisible();
		await expect(canvas.queryByText(/Waiting on you/)).toBeNull();
		const [row] = heads(canvasElement);
		if (!row) throw new Error("A closed row is needed");
		await userEvent.click(row);
		await expect(row).toHaveAttribute("aria-expanded", "true");
		await userEvent.click(row);
		await expect(row).toHaveAttribute("aria-expanded", "false");
	},
};

export const NothingWaits: Story = {
	args: { model: buildForYouModel(PLANS, [], []) },
};

export const Narrow: Story = {
	args: { model: SIX },
	decorators: [
		(Story) => (
			<div className="@container w-[420px] bg-background p-3 text-[13px]">
				<Story />
			</div>
		),
	],
};
