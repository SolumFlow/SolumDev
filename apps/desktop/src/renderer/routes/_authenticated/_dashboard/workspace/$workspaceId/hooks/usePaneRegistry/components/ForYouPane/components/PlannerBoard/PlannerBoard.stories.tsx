import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import {
	COORDINATOR_DOWN_BOARD,
	EMERGENCY_STOP_BOARD,
	READ_ONLY_BOARD,
	SIMULATION_BOARD,
	STALE_SOURCE_BOARD,
	TWO_FREE_BOARD,
	WATCHDOG_ALARM_BOARD,
} from "./fixtures";
import { PlannerBoard } from "./PlannerBoard";

const meta = {
	component: PlannerBoard,
	decorators: [
		(Story) => (
			<div className="@container w-[960px] bg-background p-6 text-[13px]">
				<Story />
			</div>
		),
	],
	args: {
		board: { kind: "ready", data: SIMULATION_BOARD },
		onCommand: fn(async () => true),
		onEmergencyStop: fn(async () => true),
		onMarkRead: fn(async () => true),
		onRetry: fn(),
	},
} satisfies Meta<typeof PlannerBoard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Simulation: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Simulation")).toBeVisible();
		await userEvent.click(canvas.getByRole("button", { name: /P · F2/ }));
		await userEvent.click(
			canvas.getByRole("button", { name: "Give priority" }),
		);
		await expect(args.onCommand).toHaveBeenCalledWith({
			kind: "priority-give",
			phaseKey: "sim-crm-test/P/F2",
		});
	},
};

export const ReadOnly: Story = {
	args: { board: { kind: "ready", data: READ_ONLY_BOARD } },
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByText("Read-only")).toBeVisible();
	},
};

export const CoordinatorNotRunning: Story = {
	args: { board: { kind: "ready", data: COORDINATOR_DOWN_BOARD } },
};

export const StaleSource: Story = {
	args: { board: { kind: "ready", data: STALE_SOURCE_BOARD } },
};

export const EmergencyStop: Story = {
	args: { board: { kind: "ready", data: EMERGENCY_STOP_BOARD } },
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: "Turn emergency stop off" }),
		);
		await expect(args.onEmergencyStop).not.toHaveBeenCalled();
		await userEvent.click(
			canvas.getByRole("button", { name: "Yes, hand out work again" }),
		);
		await expect(args.onEmergencyStop).toHaveBeenCalledWith(false);
	},
};

export const WatchdogAlarm: Story = {
	args: { board: { kind: "ready", data: WATCHDOG_ALARM_BOARD } },
};

export const TwoPlacesFree: Story = {
	args: { board: { kind: "ready", data: TWO_FREE_BOARD } },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const first = canvas.getByRole("button", { name: /P · F2/ });
		first.focus();
		await userEvent.keyboard("{ArrowDown}");
		await expect(canvas.getByRole("button", { name: /R · H1/ })).toHaveFocus();
	},
};

export const HostWithoutPlanner: Story = {
	args: { board: { kind: "unsupported" } },
};

export const Loading: Story = {
	args: { board: { kind: "loading" } },
};

export const ReadError: Story = {
	args: {
		board: { kind: "error", message: "connect ECONNREFUSED 127.0.0.1:4410" },
	},
};
