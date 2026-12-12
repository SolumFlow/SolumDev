import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import type { PlanRecipient } from "../../../../utils/planRecipients";
import { PlanMessageBox } from "./PlanMessageBox";

const agent = { agentId: "claude", startedAt: 1 };

const plate: PlanRecipient = {
	workspaceId: "ws-plate",
	workspaceName: "Plate",
	terminalId: "t-plate",
	agent,
	confirmed: true,
	phase: 13,
	terminalNumber: null,
};

const voorman: PlanRecipient = {
	workspaceId: "ws-voorman",
	workspaceName: "dev (ci:local)",
	terminalId: "t-voorman",
	agent,
	confirmed: true,
	phase: null,
	terminalNumber: null,
};

const meta = {
	component: PlanMessageBox,
	decorators: [
		(Story) => (
			<div className="w-[640px] bg-background p-6 text-[13px]">
				<Story />
			</div>
		),
	],
	args: {
		suggestions: [
			"Continue with phase 6",
			"Put the phases that do not wait on the check to work in parallel now",
			"What holds this plan back?",
		],
		voorman,
		sessions: [plate],
		defaultTerminalId: "t-plate",
		onSend: fn(async () => true),
	},
} satisfies Meta<typeof PlanMessageBox>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SendASuggestion: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("radio", { name: "Plate · phase 13" }),
		).toHaveAttribute("aria-checked", "true");
		await userEvent.click(
			canvas.getByRole("button", { name: /work in parallel now/ }),
		);
		const box = canvas.getByRole("textbox");
		await userEvent.click(canvas.getByRole("button", { name: /Send/ }));
		await expect(args.onSend).toHaveBeenCalledWith(
			"Put the phases that do not wait on the check to work in parallel now",
			plate,
			expect.any(String),
		);
		await waitFor(() => expect(box).toHaveValue(""));
	},
};

export const NobodyChosenYet: Story = {
	args: {
		sessions: [
			{ ...plate, terminalId: "t-1", terminalNumber: 1 },
			{ ...plate, terminalId: "t-2", terminalNumber: 2 },
		],
		defaultTerminalId: null,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.type(canvas.getByRole("textbox"), "Hello");
		await expect(canvas.getByRole("button", { name: /Send/ })).toBeDisabled();
		await expect(
			canvas.getByText("Choose who gets the message."),
		).toBeVisible();
	},
};

export const NoRecipient: Story = {
	args: { voorman: null, sessions: [], defaultTerminalId: null },
};
