import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import type { ModelPhase } from "../../../../utils/buildForYouModel";
import { quietPhaseStatus } from "../../../../utils/phaseStatus";
import { PhaseChips } from "./PhaseChips";

const phases: ModelPhase[] = (
	[
		{
			n: 1,
			title: "The amount of an estimate",
			state: "done",
			sessionName: null,
		},
		{ n: 2, title: "Saved amounts", state: "done", sessionName: null },
		{
			n: 3,
			title: "Pick a contact person",
			state: "running",
			sessionName: "estimate",
		},
		{ n: 4, title: "Several recipients", state: "you", sessionName: null },
		{ n: 5, title: "Wrap-up", state: "later", sessionName: null },
	] as const
).map((phase) => ({
	...phase,
	status: quietPhaseStatus(phase.state === "done" ? "done" : "todo"),
}));

const meta = {
	component: PhaseChips,
	decorators: [
		(Story) => (
			<div className="bg-card p-6">
				<Story />
			</div>
		),
	],
	args: { phases, workingPhases: new Set([3]), onJump: () => {} },
} satisfies Meta<typeof PhaseChips>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AgentWorksNow: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.hover(canvas.getByText("Pick a contact person"));
		const body = within(canvasElement.ownerDocument.body);
		await waitFor(() =>
			expect(body.getByRole("tooltip")).toHaveTextContent("works on it now"),
		);
	},
};

export const StartedButQuiet: Story = {
	args: { workingPhases: new Set() },
};
