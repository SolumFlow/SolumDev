import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { CheckQueue } from "./CheckQueue";
import {
	ALLOWED_STATUS,
	ASK_STATUS,
	EMPTY_QUEUE,
	FULL_QUEUE,
	ONE_GONE,
	QUEUE_NOW,
} from "./fixtures";

const meta = {
	component: CheckQueue,
	decorators: [
		(Story) => (
			<div className="@container w-[1100px] bg-background p-5 text-[13px]">
				<Story />
			</div>
		),
	],
	args: {
		status: ALLOWED_STATUS,
		reading: FULL_QUEUE,
		readError: null,
		now: QUEUE_NOW,
		pending: null,
		onAllow: fn(async () => {}),
		onChange: fn(),
		onOpenLog: fn(),
	},
} satisfies Meta<typeof CheckQueue>;

export default meta;
type Story = StoryObj<typeof meta>;

const waitingRows = (card: HTMLElement) =>
	[...card.querySelectorAll("li")].filter((row) =>
		within(row).queryByRole("button", { name: "Move up" }),
	);

export const FullQueue: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		const server = canvas.getByRole("article", { name: "Build server" });
		await expect(within(server).getAllByText("#42")).toHaveLength(2);
		await expect(within(server).getByText(/running 12/)).toBeVisible();
		await expect(waitingRows(server)).toHaveLength(3);
		const [first, second, third] = waitingRows(server);
		if (!first || !second || !third) throw new Error("three waiting rows");
		await expect(
			within(first).getByRole("button", { name: "Move up" }),
		).toBeDisabled();
		await expect(within(first).getByText(/start ~/)).toBeVisible();
		await expect(
			within(third).getByRole("button", { name: "Cancel" }),
		).toBeDisabled();
		await userEvent.click(
			within(first).getByRole("button", { name: "Move down" }),
		);
		await expect(args.onChange).toHaveBeenLastCalledWith({
			kind: "move",
			entryId: "build-server:300",
			before: "build-server:200",
		});
		await userEvent.click(
			within(third).getByRole("button", { name: "Move to the front" }),
		);
		await expect(args.onChange).toHaveBeenLastCalledWith({
			kind: "move",
			entryId: "build-server:400",
			toFront: true,
		});
		await userEvent.click(within(server).getByRole("button", { name: "Log" }));
		await expect(args.onOpenLog).toHaveBeenCalledWith(
			"build-server:e2e-0101.log",
		);
		const laptop = canvas.getByRole("article", { name: "Laptop at home" });
		await expect(
			within(laptop).getByText(/measured once a minute/),
		).toBeVisible();
		await expect(
			within(laptop).getByText("Nothing runs or waits here."),
		).toBeVisible();
	},
};

export const Cancelling: Story = {
	play: async ({ canvasElement, args }) => {
		const server = within(canvasElement).getByRole("article", {
			name: "Build server",
		});
		const [first] = waitingRows(server);
		if (!first) throw new Error("a waiting row");
		await userEvent.click(
			within(first).getByRole("button", { name: "Cancel" }),
		);
		const dialog = await within(document.body).findByRole("alertdialog");
		await waitFor(() =>
			expect(within(dialog).getByText(/cannot be undone/)).toBeVisible(),
		);
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Cancel check" }),
		);
		await expect(args.onChange).toHaveBeenLastCalledWith({
			kind: "cancel",
			entryId: "build-server:200",
		});
	},
};

export const Moving: Story = {
	args: {
		pending: {
			kind: "move",
			entryId: "build-server:400",
			toFront: true,
		},
	},
	play: async ({ canvasElement }) => {
		const server = within(canvasElement).getByRole("article", {
			name: "Build server",
		});
		const rows = waitingRows(server);
		await expect(rows[0]).toHaveTextContent("typecheck");
		await expect(rows[0]).toHaveClass("opacity-50");
		await expect(
			within(rows[1] as HTMLElement).getByRole("button", { name: "Move up" }),
		).toBeDisabled();
	},
};

export const OneUnreachable: Story = {
	args: { reading: ONE_GONE },
	play: async ({ canvasElement }) => {
		const laptop = within(canvasElement).getByRole("article", {
			name: "Laptop at home",
		});
		await expect(within(laptop).getByText(/No answer since/)).toBeVisible();
		await expect(within(laptop).getByText(/timed out/)).toBeVisible();
		await expect(within(laptop).queryByText("CPU")).toBeNull();
	},
};

export const EmptyQueue: Story = {
	args: { reading: EMPTY_QUEUE },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getAllByText("Nothing runs or waits here."),
		).toHaveLength(2);
	},
};

export const ReadFailed: Story = {
	args: {
		reading: { ...FULL_QUEUE, error: "The read command took too long" },
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText(/could not be read/)).toBeVisible();
		await expect(
			canvas.getByRole("article", { name: "Build server" }),
		).toBeVisible();
	},
};

export const AskFirst: Story = {
	args: { status: ASK_STATUS, reading: undefined },
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText(/scripts\/read-the-check-queue\.mjs/),
		).toBeVisible();
		await userEvent.click(canvas.getByRole("button", { name: "Allow" }));
		await waitFor(() => expect(args.onAllow).toHaveBeenCalled());
	},
};

export const Narrow: Story = {
	decorators: [
		(Story) => (
			<div className="@container w-[340px] bg-background p-4 text-[13px]">
				<Story />
			</div>
		),
	],
	play: async ({ canvasElement }) => {
		const server = within(canvasElement).getByRole("article", {
			name: "Build server",
		});
		const right = server.getBoundingClientRect().right;
		for (const row of waitingRows(server)) {
			await expect(row.getBoundingClientRect().right).toBeLessThanOrEqual(
				right,
			);
			const cancel = within(row).queryByRole("button", { name: "Cancel" });
			if (cancel) {
				await expect(cancel.getBoundingClientRect().right).toBeLessThanOrEqual(
					right,
				);
			}
		}
	},
};

export const WithPlanAndPhase: Story = {
	args: {
		sessionOf: (workspaceId) =>
			workspaceId === "ws-invoices"
				? {
						terminalId: null,
						plan: "Invoice export",
						phase: { current: 3, name: "Export to CSV" },
					}
				: null,
		onOpenPlan: fn(),
	},
	play: async ({ canvasElement, args }) => {
		const server = within(canvasElement).getByRole("article", {
			name: "Build server",
		});
		const [planLink] = within(server).getAllByRole("button", {
			name: "Invoice export · phase 3 · Export to CSV",
		});
		if (!planLink) throw new Error("a plan link");
		await userEvent.click(planLink);
		await expect(args.onOpenPlan).toHaveBeenCalledWith("Invoice export");
		await expect(within(server).getAllByText("invoice-export")).toHaveLength(2);
	},
};
