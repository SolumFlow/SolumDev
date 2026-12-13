import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { HostSilentBanner } from "./HostSilentBanner";

const meta = {
	component: HostSilentBanner,
	decorators: [
		(Story) => (
			<div className="w-[720px] bg-background p-6 text-foreground">
				<Story />
			</div>
		),
	],
	args: {
		silentSince: Date.UTC(2026, 4, 12, 13, 41),
		onReconnect: fn(),
	},
} satisfies Meta<typeof HostSilentBanner>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SilentSinceATime: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByRole("alert")).toHaveTextContent(
			/Plans, checks and worktrees were not updated since /,
		);
	},
};

export const LastAnswerFailed: Story = {
	args: { silentSince: null },
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByRole("status")).toHaveTextContent(
			"The host service does not answer",
		);
	},
};

export const ReconnectSaysItIsTrying: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: "Reconnect" }));
		await expect(args.onReconnect).toHaveBeenCalledTimes(1);
		await expect(
			canvas.getByRole("button", { name: "Connecting…" }),
		).toBeDisabled();
	},
};

export const Narrow: Story = {
	decorators: [
		(Story) => (
			<div className="w-[320px]">
				<Story />
			</div>
		),
	],
};
