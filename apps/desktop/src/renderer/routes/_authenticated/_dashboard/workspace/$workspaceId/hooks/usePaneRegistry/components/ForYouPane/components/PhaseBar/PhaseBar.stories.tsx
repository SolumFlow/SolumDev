import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";
import { PhaseBar } from "./PhaseBar";

const meta = {
	component: PhaseBar,
	decorators: [
		(Story) => (
			<div className="w-[220px] bg-background p-6">
				<Story />
			</div>
		),
	],
	args: {
		phases: [
			{ n: 1, title: "Reminder rules", state: "done" },
			{ n: 2, title: "Email template", state: "done" },
			{
				n: 3,
				title: "Mail provider",
				state: "running",
				sessionName: "mail-provider",
				sessionWorking: true,
			},
			{ n: 4, title: "Settings page", state: "you" },
			{ n: 5, title: "Wrap-up", state: "later" },
		],
	},
} satisfies Meta<typeof PhaseBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AllFourStates: Story = {};

export const AllDone: Story = {
	args: {
		phases: [
			{ n: 1, title: "Read events", state: "done" },
			{ n: 2, title: "Write events", state: "done" },
			{ n: 3, title: "Wrap-up", state: "done" },
		],
	},
};

export const TooltipOnFocus: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const block = canvas.getByLabelText(
			"Phase 3 · Mail provider: running in mail-provider",
		);
		block.focus();
		const body = within(canvasElement.ownerDocument.body);
		await waitFor(() =>
			expect(body.getByRole("tooltip")).toHaveTextContent(
				"Phase 3 · Mail provider",
			),
		);
		await expect(canvas.queryByTitle(/Phase/)).toBeNull();
	},
};

export const SessionStandsStill: Story = {
	args: {
		phases: [
			{ n: 1, title: "Reminder rules", state: "done" },
			{
				n: 2,
				title: "Mail provider",
				state: "running",
				sessionName: "mail-provider",
				sessionWorking: false,
			},
			{ n: 3, title: "Settings page", state: "running" },
		],
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByLabelText("Phase 2 · Mail provider: mail-provider is idle"),
		).toBeVisible();
		await expect(
			canvas.getByLabelText("Phase 3 · Settings page: started"),
		).toBeVisible();
	},
};
