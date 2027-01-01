import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { NOOP_SESSION_ACTIONS, NOW, SESSION_ROWS } from "../../fixtures";
import { SessionTable } from "./SessionTable";

const meta = {
	component: SessionTable,
	decorators: [
		(Story) => (
			<div className="@container w-[1100px] bg-background p-5 text-[13px]">
				<Story />
			</div>
		),
	],
	args: {
		rows: SESSION_ROWS,
		projectName: "Billing app",
		statusState: "ready",
		now: NOW,
		actions: NOOP_SESSION_ACTIONS,
		sort: undefined,
		grouping: "none",
		onGroupingChange: fn(),
		onAnswer: fn(),
	},
} satisfies Meta<typeof SessionTable>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Flat: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("all plans")).toBeVisible();
		await userEvent.click(canvas.getByRole("button", { name: "Answer" }));
		await expect(args.onAnswer).toHaveBeenCalledWith("ws-calendar");
		await expect(canvas.getByText("Waiting on you")).toBeVisible();
		await expect(canvas.getByText("Waiting for a check")).toBeVisible();
		await expect(canvas.getByText("phase 6")).toBeVisible();
		await expect(
			canvas.getAllByRole("button", { name: "Open" }),
		).not.toHaveLength(0);
	},
};

export const ByPlan: Story = {
	args: { grouping: "plan" },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("heading", { name: /Without a plan/ }),
		).toBeVisible();
	},
};

export const ByStatus: Story = {
	args: { grouping: "status" },
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("heading", { name: /On the test server/ }),
		).toBeVisible();
		await userEvent.click(canvas.getByRole("radio", { name: "None" }));
		await expect(args.onGroupingChange).toHaveBeenCalledWith("none");
	},
};

export const OpenDetails: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const [first] = canvas.getAllByRole("button", { name: /^Show details of/ });
		if (!first) throw new Error("a details button");
		await userEvent.click(first);
		await expect(
			canvas.getAllByRole("button", { name: /^Hide details of/ }),
		).toHaveLength(1);
	},
};

export const NoSessions: Story = {
	args: { rows: [] },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("No sessions in this project."),
		).toBeVisible();
	},
};

export const Narrow: Story = {
	decorators: [
		(Story) => (
			<div className="@container w-[360px] bg-background p-4 text-[13px]">
				<Story />
			</div>
		),
	],
	play: async ({ canvasElement }) => {
		const section = within(canvasElement).getByRole("region", {
			name: "All sessions",
		});
		const right = section.getBoundingClientRect().right;
		for (const button of within(section).getAllByRole("button")) {
			await expect(button.getBoundingClientRect().right).toBeLessThanOrEqual(
				right + 1,
			);
		}
	},
};
