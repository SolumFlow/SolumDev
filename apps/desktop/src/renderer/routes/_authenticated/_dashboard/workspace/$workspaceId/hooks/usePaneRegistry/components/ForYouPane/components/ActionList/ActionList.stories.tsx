import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ForYouAction } from "renderer/routes/_authenticated/_dashboard/hooks/useForYouActions";
import { useForYouFocusStore } from "renderer/routes/_authenticated/_dashboard/stores/forYouFocusStore";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import {
	CALENDAR_ACTION,
	CALENDAR_PLAN,
	DNS_ACTION,
	INVOICE_PLAN,
	MAIL_KEY_ACTION,
	MANY_ACTIONS,
	NOW,
	PUBLISH_ACTION,
} from "../../fixtures";
import { buildForYouModel } from "../../utils/buildForYouModel";
import { ActionRow } from "../ActionRow";
import { ActionList } from "./ActionList";

const listOf = (all: ForYouAction[]) => {
	const { actions, laterActions } = buildForYouModel(
		[INVOICE_PLAN, CALENDAR_PLAN],
		all,
		[],
	);
	return { actions, later: laterActions };
};

const meta = {
	component: ActionList,
	decorators: [
		(Story) => (
			<div className="@container w-[900px] bg-background p-5 text-[13px]">
				<Story />
			</div>
		),
	],
	args: {
		loaded: true,
		...listOf([DNS_ACTION, MAIL_KEY_ACTION, CALENDAR_ACTION, PUBLISH_ACTION]),
		now: NOW,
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
				onOpenSession={() => {}}
			/>
		),
		renderSessionChip: (workspaceId) => (
			<span className="rounded-md bg-muted px-1.5 py-0.5 text-[11.5px]">
				{workspaceId}
			</span>
		),
		onOpenPlan: fn(),
	},
	beforeEach: () => useForYouFocusStore.getState().clear(),
} satisfies Meta<typeof ActionList>;

export default meta;
type Story = StoryObj<typeof meta>;

const heads = (canvasElement: HTMLElement) =>
	within(canvasElement)
		.getAllByRole("button")
		.filter(
			(button) => button.closest("h3") && button.hasAttribute("aria-expanded"),
		);

export const NewestOnTopAllClosed: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const rows = heads(canvasElement);
		await expect(rows[0]).toHaveTextContent(CALENDAR_ACTION.title);
		await expect(rows[1]).toHaveTextContent(MAIL_KEY_ACTION.title);
		await expect(rows[2]).toHaveTextContent(DNS_ACTION.title);
		await expect(rows[3]).toHaveTextContent(PUBLISH_ACTION.title);
		for (const row of rows)
			await expect(row).toHaveAttribute("aria-expanded", "false");
		await expect(
			canvas.getByRole("heading", { name: "Comes later · 1" }),
		).toBeVisible();
	},
};

export const OpenRow: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(heads(canvasElement)[1] as HTMLElement);
		await expect(canvas.getByRole("button", { name: "Done" })).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Go to the session" }),
		).toBeVisible();
		await expect(canvas.getByText(/about 5 minutes/)).toBeVisible();
	},
};

export const FiftyActions: Story = {
	args: listOf(MANY_ACTIONS),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(heads(canvasElement)).toHaveLength(15);
		await userEvent.click(
			canvas.getByRole("button", { name: "Show 35 older actions" }),
		);
		await expect(heads(canvasElement)).toHaveLength(50);
	},
};

export const OpenedFromALinkPastTheFirstFifteen: Story = {
	args: listOf(MANY_ACTIONS),
	play: async ({ canvasElement }) => {
		useForYouFocusStore
			.getState()
			.focus({ kind: "item", id: "action-many-30" });
		await waitFor(() => expect(heads(canvasElement)).toHaveLength(50));
		await expect(heads(canvasElement)[30]).toHaveAttribute(
			"aria-expanded",
			"true",
		);
	},
};

export const OnlyLater: Story = {
	args: listOf([PUBLISH_ACTION]),
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("You need to do nothing now."),
		).toBeVisible();
	},
};

export const Empty: Story = { args: listOf([]) };

export const Narrow: Story = {
	args: listOf([...MANY_ACTIONS.slice(0, 6), PUBLISH_ACTION]),
	decorators: [
		(Story) => (
			<div className="@container w-[420px] bg-background p-3 text-[13px]">
				<Story />
			</div>
		),
	],
};
