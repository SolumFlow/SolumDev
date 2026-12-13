import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { PLAN_STATUS_ORDER } from "../../utils/planStatus";
import { PlanStatusChip } from "./PlanStatusChip";

const meta = {
	component: PlanStatusChip,
	decorators: [
		(Story) => (
			<div className="bg-background p-6">
				<Story />
			</div>
		),
	],
	args: { kind: "stuck" },
} satisfies Meta<typeof PlanStatusChip>;

export default meta;
type Story = StoryObj<typeof meta>;

export const EveryStatus: Story = {
	render: () => (
		<div className="flex flex-wrap gap-2">
			{PLAN_STATUS_ORDER.map((kind) => (
				<PlanStatusChip key={kind} kind={kind} />
			))}
		</div>
	),
};

export const RuleOnHover: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.hover(canvas.getByText("Silent for days"));
		const body = within(canvasElement.ownerDocument.body);
		await waitFor(() =>
			expect(body.getByRole("tooltip")).toHaveTextContent(
				"Two days without word",
			),
		);
	},
};
