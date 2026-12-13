import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { VoormanVerdict } from "./VoormanVerdict";

const NOW = Date.parse("2026-12-12T15:10:00Z");

const round = {
	version: 1 as const,
	roundAt: "2026-12-12T15:00:00Z",
	nextRoundAt: "2026-12-12T15:30:00Z",
	slots: { free: 1, total: 5, limitedBy: "week budget at 82%" },
	pullRequests: [],
	plans: [
		{
			plan: "plate",
			next: 14,
			phases: [
				{
					phase: 11,
					verdict: "held" as const,
					reason: "dependency" as const,
					detail: "waits for #512 in dev",
					source: "SOL-3101",
				},
				{
					phase: 15,
					verdict: "held" as const,
					reason: "shared-file" as const,
					detail: "editor/plate-basis.ts",
					source: null,
				},
				{
					phase: 14,
					verdict: "candidate" as const,
					reason: null,
					detail: null,
					source: null,
				},
			],
		},
	],
};

const meta = {
	component: VoormanVerdict,
	decorators: [
		(Story) => (
			<div className="max-w-xl bg-background p-6">
				<Story />
			</div>
		),
	],
	args: {
		board: { assessment: round, requests: [] },
		planKey: "plate",
		planTitle: "Plate",
		now: NOW,
		onReassess: fn(async () => true),
	},
} satisfies Meta<typeof VoormanVerdict>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NextPhase: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText(/phase 14 next/)).toBeVisible();
		await userEvent.click(canvas.getByText("Why other phases wait"));
		await expect(
			canvas.getByText(/Phase 11: waits for another phase/),
		).toBeVisible();
		await userEvent.click(canvas.getByRole("button", { name: "Reassess" }));
		await expect(args.onReassess).toHaveBeenCalled();
	},
};

export const NothingStarts: Story = {
	args: {
		board: {
			assessment: {
				...round,
				plans: [
					{
						plan: "plate",
						next: null,
						phases: [
							{
								phase: 7,
								verdict: "held",
								reason: "parent-closed",
								detail: "SOL-3079 closed 2 s after #495",
								source: "Linear",
							},
						],
					},
				],
			},
			requests: [],
		},
	},
};

export const NoRoundYet: Story = {
	args: { board: { assessment: null, requests: [] } },
};

export const AskedAndWaiting: Story = {
	args: {
		board: {
			assessment: round,
			requests: [
				{
					id: "request-1",
					kind: "reassess",
					target: { plan: "plate" },
					requestedAt: NOW - 120_000,
					status: "open",
				},
			],
		},
	},
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button", {
				name: "Comes in his next round",
			}),
		).toBeDisabled();
	},
};

export const Refused: Story = {
	args: {
		board: {
			assessment: round,
			requests: [
				{
					id: "request-1",
					kind: "reassess",
					target: { plan: "plate" },
					requestedAt: NOW - 600_000,
					status: "refused",
					answer: "Two sessions already run in this plan.",
					answeredAt: NOW - 300_000,
				},
			],
		},
	},
};
