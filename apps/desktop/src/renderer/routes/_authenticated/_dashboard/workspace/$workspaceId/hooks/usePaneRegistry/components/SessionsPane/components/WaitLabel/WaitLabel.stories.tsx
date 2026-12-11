import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ReactNode } from "react";
import { expect } from "storybook/test";
import { WaitLabel } from "./WaitLabel";

const NOW = Date.parse("2026-12-11T18:00:00Z");

const LONG_NEEDS =
	"Bekijk de regeltabel op http://localhost:5220 (offerte, factuur, creditnota); daarna zet ik de build uit";

const LONGEST_NEEDS =
	"Kijk naar de nieuwe regeltabel en zeg of de volgorde van offerte, factuur en creditnota klopt voor elke klant. "
		.repeat(3)
		.slice(0, 300);

/** The same cell and column width as the "Waiting on" column of a session row, with the checks column right after it. */
function SessionColumns({ children }: { children: ReactNode }) {
	return (
		<div className="grid grid-cols-[160px_150px] gap-x-3.5 bg-background p-6">
			<span
				data-testid="wait-column"
				className="flex w-full min-w-0 flex-col items-start gap-1"
			>
				{children}
			</span>
			<span className="rounded border border-dashed border-border px-2 text-xs text-muted-foreground">
				checks
			</span>
		</div>
	);
}

const meta = {
	component: WaitLabel,
	decorators: [
		(Story) => (
			<SessionColumns>
				<Story />
			</SessionColumns>
		),
	],
	args: {
		now: NOW,
		lastAgentEventAt: null,
		waitingOn: { kind: "you", needs: LONG_NEEDS },
	},
} satisfies Meta<typeof WaitLabel>;

export default meta;
type Story = StoryObj<typeof meta>;

async function staysInColumn(canvasElement: HTMLElement) {
	const column = canvasElement.querySelector("[data-testid=wait-column]");
	const note = column?.querySelector("small");
	if (!column || !note) throw new Error("no note in the column");
	const columnRight = column.getBoundingClientRect().right;
	await expect(note.getBoundingClientRect().right).toBeLessThanOrEqual(
		columnRight + 0.5,
	);
	await expect(note.scrollWidth).toBeLessThanOrEqual(note.clientWidth + 1);
}

export const LongNeeds: Story = {
	play: async ({ canvasElement }) => staysInColumn(canvasElement),
};

export const LongestNeeds: Story = {
	args: { waitingOn: { kind: "you", needs: LONGEST_NEEDS } },
	play: async ({ canvasElement }) => staysInColumn(canvasElement),
};

export const QueuedCheck: Story = {
	args: {
		waitingOn: {
			kind: "queued",
			check: {
				name: "e2e",
				state: "queued",
				position: 6,
				since: "2026-12-11T17:26:38Z",
				stale: false,
			},
		},
	},
};

export const Questions: Story = {
	args: { waitingOn: { kind: "questions", count: 2, failed: false } },
};
