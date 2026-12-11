import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import {
	CALENDAR_PLAN,
	FINISHED_PLAN,
	INVOICE_PLAN,
	NOOP_PLAN_COMMANDS,
	NOW,
	SEARCH_PLAN,
	SESSION_ROWS,
} from "../../../../fixtures";
import {
	buildForYouModel,
	type PlanInput,
} from "../../../../utils/buildForYouModel";
import { planStatus } from "../../../../utils/planStatus";
import type { PlanTableEntry } from "../../../PlanTable";
import { PlanStatusBar } from "./PlanStatusBar";

function entryOf(
	plan: PlanInput,
	marks: { queued?: boolean } = {},
): PlanTableEntry {
	const [model] = buildForYouModel([plan], [], []).plans;
	if (!model) throw new Error("The fixture has no plan");
	const queued = marks.queued ?? false;
	return {
		model,
		marked: false,
		queued,
		status: planStatus(model, SESSION_ROWS, false, NOW, queued),
	};
}

const STALLED: PlanInput = {
	...SEARCH_PLAN,
	key: "261120-stalled",
	title: "Stalled import",
	updated: "2026-12-01",
	phases: SEARCH_PLAN.phases.map((phase, index) =>
		index === 0 ? { ...phase, status: "completed" } : phase,
	),
};

const meta = {
	component: PlanStatusBar,
	decorators: [
		(Story) => (
			<div className="w-[820px] bg-background p-6 text-[13px]">
				<Story />
			</div>
		),
	],
	args: { entry: entryOf(SEARCH_PLAN), commands: NOOP_PLAN_COMMANDS, now: NOW },
} satisfies Meta<typeof PlanStatusBar>;

export default meta;
type Story = StoryObj<typeof meta>;

async function buttonsAre(canvasElement: HTMLElement, names: string[]) {
	const canvas = within(canvasElement);
	await expect(
		canvas.getAllByRole("button").map((button) => button.textContent),
	).toEqual(names);
}

export const NotStarted: Story = {
	play: ({ canvasElement }) =>
		buttonsAre(canvasElement, ["Plan it with the voorman", "Start now"]),
};

export const InTheQueue: Story = {
	args: { entry: entryOf(SEARCH_PLAN, { queued: true }) },
	play: ({ canvasElement }) =>
		buttonsAre(canvasElement, ["Start now", "Take out of the queue"]),
};

export const StalledWithoutWorkspace: Story = {
	args: { entry: entryOf(STALLED) },
	play: async ({ canvasElement }) => {
		await buttonsAre(canvasElement, [
			"Continue",
			"Plan it with the voorman",
			"Mark as done",
		]);
		await expect(
			within(canvasElement).getByText(/and no workspace$/),
		).toBeVisible();
	},
};

export const StalledWithWorkspace: Story = {
	args: {
		entry: entryOf({
			...STALLED,
			workspaces: [
				{
					workspaceId: "ws-stalled",
					name: "stalled-import",
					mergedIntoBase: false,
				},
			],
		}),
	},
	play: ({ canvasElement }) =>
		buttonsAre(canvasElement, ["Continue", "Look at it", "Mark as done"]),
};

export const InCheck: Story = {
	args: { entry: entryOf(INVOICE_PLAN) },
	play: ({ canvasElement }) =>
		buttonsAre(canvasElement, ["Look at it", "Mark as done"]),
};

export const WaitsOnYou: Story = {
	args: { entry: entryOf(CALENDAR_PLAN) },
	play: ({ canvasElement }) => buttonsAre(canvasElement, ["Look at it"]),
};

export const DoneNotCleanedUp: Story = {
	args: { entry: entryOf(FINISHED_PLAN) },
	play: ({ canvasElement }) =>
		buttonsAre(canvasElement, ["Clean up the workspace"]),
};
