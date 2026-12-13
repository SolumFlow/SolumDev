import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import type { SessionRow } from "../../../SessionsPane/utils/deriveSessionRows";
import { NOOP_SESSION_ACTIONS, NOW, SESSION_ROWS } from "../../fixtures";
import { VoormanStrip } from "./VoormanStrip";

const voorman = SESSION_ROWS.find(
	(row) => row.activity && !row.activity.unreadable && row.activity.isVoorman,
) as SessionRow;

const LONG_STEP =
	"queue read again · run of the export merged · e2e of the reminder mail stopped after 17 hours on an old commit · four build workers · price list check red on a time limit, started again";

function reporting(minutesAgo: number, step: string | null): SessionRow {
	return {
		...voorman,
		agentStatus: "idle",
		waitingOn: { kind: "idle" },
		activity: {
			unreadable: false,
			plan: null,
			phase: null,
			step,
			needs: null,
			isVoorman: true,
			updatedAt: new Date(NOW - minutesAgo * 60_000).toISOString(),
			staleForMs: null,
		},
	};
}

const meta = {
	component: VoormanStrip,
	decorators: [
		(Story) => (
			<div className="@container w-[760px] bg-background p-6 text-foreground">
				<Story />
			</div>
		),
	],
	args: {
		row: reporting(8, LONG_STEP),
		now: NOW,
		look: null,
		round: { at: NOW - 8 * 60_000, nextAt: NOW + 22 * 60_000 },
		actions: {
			...NOOP_SESSION_ACTIONS,
			startVoorman: fn(async () => {}),
			openTerminal: fn(),
		},
	},
} satisfies Meta<typeof VoormanStrip>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WaitsForHisNextRound: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText(/^next round ± /)).toBeVisible();
		await expect(canvas.getByText(LONG_STEP)).not.toBeVisible();
	},
};

export const LastStepOpens: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const toggle = canvas.getByRole("button", { name: "His last step" });
		await expect(toggle).toHaveAttribute("aria-expanded", "false");
		await userEvent.click(toggle);
		await expect(toggle).toHaveAttribute("aria-expanded", "true");
		await expect(canvas.getByText(LONG_STEP)).toBeVisible();
	},
};

export const DoingHisRound: Story = {
	args: { row: voorman },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("doing his round"),
		).toBeVisible();
	},
};

export const StoppedCanBeStarted: Story = {
	args: { row: reporting(190, null), round: null },
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText(/^quiet for /)).toBeVisible();
		await expect(
			canvas.queryByRole("button", { name: "His last step" }),
		).toBeNull();
		await userEvent.click(
			canvas.getByRole("button", { name: "Start voorman" }),
		);
		await expect(args.actions.startVoorman).toHaveBeenCalledWith(
			voorman.workspaceId,
		);
	},
};

export const Narrow: Story = {
	decorators: [
		(Story) => (
			<div className="w-[360px]">
				<Story />
			</div>
		),
	],
};
