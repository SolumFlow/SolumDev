import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import type { ModelPhase } from "../../utils/buildForYouModel";
import { quietPhaseStatus } from "../../utils/phaseStatus";
import { PhaseDots } from "./PhaseDots";

const phase = (
	n: number,
	status: ModelPhase["status"],
	extra: Partial<ModelPhase> = {},
): ModelPhase => ({
	n,
	title: `Phase ${n}`,
	state: "later",
	sessionName: null,
	sessionWorking: false,
	status,
	...extra,
});

const meta = {
	component: PhaseDots,
	decorators: [
		(Story) => (
			<div className="w-[172px] bg-background p-6">
				<Story />
			</div>
		),
	],
	args: {
		phases: [
			phase(1, quietPhaseStatus("done")),
			phase(2, quietPhaseStatus("done")),
			phase(3, quietPhaseStatus("started"), {
				state: "running",
				sessionName: "export-csv",
				sessionWorking: true,
			}),
			phase(4, quietPhaseStatus("todo"), { state: "you" }),
			phase(5, quietPhaseStatus("started"), {
				state: "running",
				sessionName: "import-csv",
			}),
			phase(6, quietPhaseStatus("todo")),
		],
	},
} satisfies Meta<typeof PhaseDots>;

export default meta;
type Story = StoryObj<typeof meta>;

export const EveryTint: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("list", { name: "2 of 6 phases done" }),
		).toBeVisible();
	},
};

export const ManyPhases: Story = {
	args: {
		phases: Array.from({ length: 21 }, (_, index) =>
			phase(index + 1, quietPhaseStatus(index < 12 ? "done" : "todo")),
		),
	},
};
