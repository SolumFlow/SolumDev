import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { startLoad } from "../../utils/startLoad";
import { StartLoadLine } from "./StartLoadLine";

const calm = { freeMemoryPercent: 62, loadAverage15m: 6.4, cpuCoreCount: 16 };

const meta = {
	component: StartLoadLine,
	decorators: [
		(Story) => (
			<div className="bg-background p-6">
				<Story />
			</div>
		),
	],
	args: { load: startLoad(2, calm) },
} satisfies Meta<typeof StartLoadLine>;

export default meta;
type Story = StoryObj<typeof meta>;

export const UnderTheLimit: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText(
				"2 sessions working · 62% memory free, load 6.4 on 16 cores",
			),
		).toBeInTheDocument();
	},
};

export const AboveTheLimit: Story = {
	args: { load: startLoad(6, { ...calm, loadAverage15m: 32 }) },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText(/^Above the voorman's limit: 6 sessions working/),
		).toBeInTheDocument();
	},
};

export const MachineUnknown: Story = {
	args: { load: startLoad(1, null) },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("1 session working")).toBeInTheDocument();
	},
};
