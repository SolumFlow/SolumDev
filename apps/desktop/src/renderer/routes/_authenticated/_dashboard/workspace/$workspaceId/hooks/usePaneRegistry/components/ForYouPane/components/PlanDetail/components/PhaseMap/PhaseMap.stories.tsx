import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import type { PhaseMapItem } from "./PhaseMap";
import { PhaseMap } from "./PhaseMap";

const phases: PhaseMapItem[] = [
	{ n: 1, title: "The amount of an estimate", label: "Done", tone: "ok" },
	{ n: 2, title: "Saved amounts", label: "Done", tone: "ok" },
	{ n: 3, title: "Pick a contact person", label: "Working now", tone: "busy" },
	{ n: 4, title: "Several recipients", label: "Waiting on you", tone: "you" },
	{ n: 5, title: "Send the estimate", label: "Check failed", tone: "bad" },
	{ n: 6, title: "The pdf", label: "Check running", tone: "info" },
	{ n: 7, title: "The mail", label: "Ready to merge", tone: "paused" },
	{ n: 8, title: "Wrap-up", label: "Not started", tone: "mute" },
];

const meta = {
	component: PhaseMap,
	decorators: [
		(Story) => (
			<div className="max-w-[900px] bg-background p-6">
				<Story />
			</div>
		),
	],
	args: { phases, selected: null, onSelect: () => {} },
} satisfies Meta<typeof PhaseMap>;

export default meta;
type Story = StoryObj<typeof meta>;

export const EveryState: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.hover(canvas.getByRole("button", { name: /Phase 3/ }));
		const body = within(canvasElement.ownerDocument.body);
		await waitFor(() =>
			expect(body.getByRole("tooltip")).toHaveTextContent("Working now"),
		);
	},
};

export const OneChosen: Story = {
	args: { selected: 5 },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("button", { name: /Phase 5/ }),
		).toHaveAttribute("aria-pressed", "true");
	},
};
