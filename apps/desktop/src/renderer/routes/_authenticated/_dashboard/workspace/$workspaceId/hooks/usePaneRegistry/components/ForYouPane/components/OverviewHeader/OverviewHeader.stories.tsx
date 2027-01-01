import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { OverviewHeader } from "./OverviewHeader";

const NOW = Date.UTC(2026, 4, 12, 13, 47);

const meta = {
	component: OverviewHeader,
	decorators: [
		(Story) => (
			<div className="@container w-[760px] bg-background p-6 text-foreground">
				<Story />
			</div>
		),
	],
	args: {
		projectName: "invoices",
		now: NOW,
		counts: {
			mockUps: 2,
			actions: 4,
			working: 2,
			running: 2,
			queued: 2,
			red: 1,
		},
	},
} satisfies Meta<typeof OverviewHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ThingsWaitRunAndAreRed: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText("2 mock-ups and 4 actions wait on you."),
		).toBeVisible();
		await expect(
			canvas.getByText(
				"2 sessions work, 2 checks run, 2 checks wait their turn.",
			),
		).toBeVisible();
		await expect(canvas.getByText("1 check is red.")).toBeVisible();
	},
};

export const NothingWaitsNothingRuns: Story = {
	args: {
		counts: {
			mockUps: 0,
			actions: 0,
			working: 0,
			running: 0,
			queued: 0,
			red: 0,
		},
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Nothing waits on you.")).toBeVisible();
		await expect(canvas.getByText("Nothing runs now.")).toBeVisible();
	},
};

export const ZeroIsLeftOut: Story = {
	args: {
		counts: {
			mockUps: 1,
			actions: 0,
			working: 1,
			running: 0,
			queued: 0,
			red: 0,
		},
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("1 mock-up waits on you.")).toBeVisible();
		await expect(canvas.getByText("1 session works.")).toBeVisible();
		await expect(canvas.queryByText(/check/)).toBeNull();
	},
};

export const Live: Story = {
	args: {
		live: {
			connected: true,
			lastChangeAt: NOW - 60_000,
			silentSince: null,
		},
	},
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("live · last change 1 minute ago"),
		).toBeVisible();
	},
};

export const LiveBeforeTheFirstChange: Story = {
	args: {
		live: { connected: true, lastChangeAt: null, silentSince: null },
	},
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByText("live")).toBeVisible();
	},
};

export const NoConnection: Story = {
	args: {
		live: {
			connected: false,
			lastChangeAt: NOW - 9 * 60_000,
			silentSince: NOW - 6 * 60_000,
		},
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText(/^no connection since /)).toBeVisible();
		await expect(canvas.queryByText(/^live/)).toBeNull();
	},
};

export const StillConnecting: Story = {
	args: {
		live: { connected: false, lastChangeAt: null, silentSince: null },
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.queryByText(/^live/)).toBeNull();
		await expect(canvas.queryByText(/^no connection/)).toBeNull();
	},
};
