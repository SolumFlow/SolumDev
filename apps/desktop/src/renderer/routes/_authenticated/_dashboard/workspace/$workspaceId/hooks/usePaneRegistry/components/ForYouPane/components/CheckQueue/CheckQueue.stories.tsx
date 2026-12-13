import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { PullRequestActionsProvider } from "../../providers/PullRequestActionsProvider";
import { CheckQueue } from "./CheckQueue";
import {
	ALLOWED_STATUS,
	ASK_STATUS,
	EMPTY_QUEUE,
	FULL_QUEUE,
	ONE_GONE,
	OPEN_PULL_REQUESTS,
	PULL_REQUESTS_ON_ONE_CAUSE,
	QUEUE_NOW,
	SHARED_CAUSE,
	VOORMAN_ROUND,
} from "./fixtures";

type AskVoorman = ComponentProps<
	typeof PullRequestActionsProvider
>["askVoorman"];
const ASK_VOORMAN = fn<AskVoorman>(async () => true);

const meta = {
	component: CheckQueue,
	decorators: [
		(Story) => (
			<PullRequestActionsProvider
				sessions={[]}
				requests={[]}
				retests={[]}
				round={VOORMAN_ROUND}
				now={QUEUE_NOW}
				voormanAlive
				canRetestLocally={false}
				askVoorman={ASK_VOORMAN}
				retestInQueue={async () => true}
				openLog={null}
				lookOf={() => null}
			>
				<div className="@container w-[1100px] bg-background p-5 text-[13px]">
					<Story />
				</div>
			</PullRequestActionsProvider>
		),
	],
	args: {
		pullRequests: [],
		causes: [],
		status: ALLOWED_STATUS,
		reading: FULL_QUEUE,
		readError: null,
		now: QUEUE_NOW,
		pending: null,
		onAllow: fn(async () => {}),
		onRetry: fn(),
		onChange: fn(),
		onOpenLog: fn(),
		onOpenPlan: fn(),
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

const pullRequestRows = (canvasElement: HTMLElement) => {
	const card = within(canvasElement)
		.getByText(/^Open pull requests · /)
		.closest("section");
	if (!card) throw new Error("the card with open pull requests");
	return [...card.querySelectorAll("li")];
};

export const OpenPullRequestsAboveTheComputers: Story = {
	args: { pullRequests: OPEN_PULL_REQUESTS },
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		const rows = pullRequestRows(canvasElement);
		await expect(
			rows.map((row) => row.textContent?.match(/#(\d+)/)?.[1]),
		).toEqual(["41", "44", "45", "36", "47", "38"]);
		const server = canvas.getByRole("article", { name: "Build server" });
		await expect(
			rows[0]?.compareDocumentPosition(server) &
				Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
		for (const row of rows) {
			await expect(
				within(row).queryAllByRole("button", {
					name: /^(Merge|Let it be repaired|Test again)$/,
				}).length,
			).toBeLessThanOrEqual(1);
		}
		const red = rows[0] as HTMLElement;
		await userEvent.click(
			within(red).getByRole("button", { name: "Let it be repaired" }),
		);
		await waitFor(() =>
			expect(ASK_VOORMAN).toHaveBeenCalledWith(
				"repair",
				expect.objectContaining({ pr: 41 }),
			),
		);
		await userEvent.click(
			within(red).getByRole("button", { name: "Invoice export · phase 3" }),
		);
		await expect(args.onOpenPlan).toHaveBeenCalledWith("invoice-export");
	},
};

export const GreenPullRequestMergesFromItsRow: Story = {
	args: { pullRequests: OPEN_PULL_REQUESTS },
	play: async ({ canvasElement }) => {
		const green = pullRequestRows(canvasElement).at(-1) as HTMLElement;
		await expect(
			within(green).getByText("green, ready to merge"),
		).toBeVisible();
		await userEvent.click(within(green).getByRole("button", { name: "Merge" }));
		await expect(within(green).getByText("Merge #38 now?")).toBeVisible();
		await userEvent.click(within(green).getByRole("button", { name: "Merge" }));
		await waitFor(() =>
			expect(ASK_VOORMAN).toHaveBeenCalledWith(
				"merge",
				expect.objectContaining({ pr: 38 }),
				[],
			),
		);
	},
};

export const OneCauseForSeveralRedPullRequests: Story = {
	args: { pullRequests: PULL_REQUESTS_ON_ONE_CAUSE, causes: [SHARED_CAUSE] },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText("Red · 3 pull requests · one cause"),
		).toBeVisible();
		await expect(
			canvas.getByText(
				/The step unit fails in all of them with the same error, since/,
			),
		).toBeVisible();
		await expect(canvas.getByText("Test timed out in 5000ms")).toBeVisible();
		await expect(
			canvas.getByText(/would do the same work 3 times/),
		).toBeVisible();
		const shared = pullRequestRows(canvasElement).slice(0, 3);
		for (const row of shared) {
			await expect(
				within(row).getByText("Same cause, see above"),
			).toBeVisible();
			await expect(
				within(row).queryByRole("button", { name: "Let it be repaired" }),
			).toBeNull();
		}
		await expect(
			canvas.getAllByRole("button", { name: "Let it be repaired" }),
		).toHaveLength(1);
	},
};

export const FoundCauseNobodyLooksYet: Story = {
	args: {
		pullRequests: PULL_REQUESTS_ON_ONE_CAUSE,
		causes: [
			{
				...SHARED_CAUSE,
				cause: "The test computer gives each test five seconds under load.",
				diagnosis: "none",
			},
		],
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText(
				"The test computer gives each test five seconds under load.",
			),
		).toBeVisible();
		await expect(
			canvas.getByText("Nobody looks for the cause yet."),
		).toBeVisible();
	},
};

export const NoQueueInThisProject: Story = {
	args: { status: { state: "none" }, reading: undefined },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText(/This project has no check queue/),
		).toBeVisible();
		await expect(
			canvas.getByText("No plan of this project has an open pull request."),
		).toBeVisible();
	},
};

export const PullRequestsWithoutAQueue: Story = {
	args: {
		status: { state: "none" },
		reading: undefined,
		pullRequests: OPEN_PULL_REQUESTS,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(pullRequestRows(canvasElement)).toHaveLength(6);
		await expect(
			canvas.getByText(/This project has no check queue/),
		).toBeVisible();
	},
};

export const HostTooOld: Story = {
	args: { status: { state: "old-host" }, reading: undefined },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText(
				/This host service is too old to show a check queue/,
			),
		).toBeVisible();
	},
};

export const HostDidNotAnswer: Story = {
	args: {
		status: { state: "unreadable", message: "fetch failed" },
		reading: undefined,
	},
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText(
				/did not say whether this project has a check queue: fetch failed/,
			),
		).toBeVisible();
		await userEvent.click(canvas.getByRole("button", { name: "Ask again" }));
		await expect(args.onRetry).toHaveBeenCalled();
	},
};

export const NoHost: Story = {
	args: {
		status: { state: "unreadable", message: null },
		reading: undefined,
	},
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText(/The host service does not answer/),
		).toBeVisible();
	},
};

export const LookingForTheQueue: Story = {
	args: {
		status: undefined,
		reading: undefined,
		pullRequests: OPEN_PULL_REQUESTS,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText("Looking for the check queue…"),
		).toBeVisible();
		await expect(pullRequestRows(canvasElement)).toHaveLength(6);
	},
};

export const NarrowPullRequests: Story = {
	args: { pullRequests: PULL_REQUESTS_ON_ONE_CAUSE, causes: [SHARED_CAUSE] },
	decorators: [
		(Story) => (
			<div className="@container w-[340px] bg-background p-4 text-[13px]">
				<Story />
			</div>
		),
	],
	play: async ({ canvasElement }) => {
		const rows = pullRequestRows(canvasElement);
		const card = rows[0]?.closest("section");
		if (!card) throw new Error("the card with open pull requests");
		const right = card.getBoundingClientRect().right;
		for (const row of rows) {
			for (const part of row.querySelectorAll("span, button")) {
				await expect(part.getBoundingClientRect().right).toBeLessThanOrEqual(
					right + 0.5,
				);
			}
		}
	},
};
