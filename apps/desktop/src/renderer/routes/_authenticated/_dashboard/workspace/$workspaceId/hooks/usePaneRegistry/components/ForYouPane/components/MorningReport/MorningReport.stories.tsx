import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import {
	EARLIER_REPORT,
	EMPTY_REPORT,
	FULL_REPORT,
	FULL_SCALE_REPORT,
	MANY_RED_PULL_REQUESTS,
	REPORT_PULL_REQUESTS,
	SENT_REPORT,
	UNDELIVERED_REPORT,
} from "./fixtures";
import { MorningReport } from "./MorningReport";

const meta = {
	component: MorningReport,
	decorators: [
		(Story) => (
			<div className="@container w-[1100px] bg-background p-5 text-[13px]">
				<Story />
			</div>
		),
	],
	args: {
		reports: [FULL_REPORT, EARLIER_REPORT],
		waitingCount: 2,
		onShowWaiting: fn(),
		onShowChecks: fn(),
		onOpenPlan: fn(),
		onMarkRead: fn(async () => {}),
		onReply: fn(async () => ({ delivered: true })),
	},
} satisfies Meta<typeof MorningReport>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A report from a writer that knows none of the later fields still reads as a handful of lines. */
export const Full: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		for (const name of [
			/Morning report from/,
			"Checks last night",
			"Night log · 5",
			/Voorman's choices · 2/,
		]) {
			await expect(canvas.getByRole("heading", { name })).toBeVisible();
		}
		await expect(args.onMarkRead).toHaveBeenCalledWith("r-today");
		await expect(canvas.getByText("To dev: 1 pull request.")).toBeVisible();
		await expect(canvas.getByText("Yours: 2 things.")).toBeVisible();
		await expect(canvas.queryByText("Export invoices as CSV")).toBeNull();
		await userEvent.click(canvas.getAllByRole("button", { name: "Show" })[0]);
		await expect(canvas.getByText("Export invoices as CSV")).toBeVisible();
		await userEvent.click(canvas.getByRole("button", { name: "React" }));
		const box = canvas.getByRole("textbox", { name: "Your answer" });
		await expect(box).toHaveValue("About PR #42: ");
		await userEvent.type(box, "ship it");
		await userEvent.click(
			canvas.getAllByRole("button", { name: "Turn around" })[0] as HTMLElement,
		);
		await expect(
			canvas.getByText("Search filters goes first again"),
		).toBeVisible();
		await expect(canvas.getByText("1 choice turned around")).toBeVisible();
		await userEvent.click(canvas.getByRole("button", { name: "Send" }));
		await waitFor(() =>
			expect(args.onReply).toHaveBeenCalledWith(
				"r-today",
				["d-1"],
				"About PR #42: ship it",
			),
		);
	},
};

/** Without totals from the writer the app counts the rows it got, and says so. */
export const ChecksCountedFromTheRows: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("img", {
				name: "2 runs: 1 red, 1 green, 0 without a result",
			}),
		).toBeVisible();
		await expect(
			canvas.getByText(/Counted over the 2 runs this report lists\./),
		).toBeVisible();
	},
};

/** 86 runs are one bar and four numbers; the two red ones open on request, the log stays closed. */
export const FullScale: Story = {
	args: { reports: [FULL_SCALE_REPORT] },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("img", {
				name: "86 runs: 2 red, 5 green, 79 without a result",
			}),
		).toBeVisible();
		await expect(
			canvas.getByText(/the report names 3 checks \(ci, e2e, and typecheck\)/),
		).toBeVisible();
		await expect(
			canvas.getByText(/The report lists 50 of them\./),
		).toBeVisible();
		await expect(
			canvas.getByText("Nothing new went to dev last night."),
		).toBeVisible();
		await expect(canvas.queryByText(/port 5400/)).toBeNull();
		await userEvent.click(
			canvas.getByRole("button", { name: "Show the 2 red runs" }),
		);
		await expect(canvas.getByText(/port 5400/)).toBeVisible();
		await expect(canvas.getAllByRole("button", { name: "Log" })).toHaveLength(
			1,
		);

		await expect(canvas.queryByText(/woken 60 times/)).toBeNull();
		const log = canvas.getByRole("heading", { name: "Night log · 6" })
			.parentElement as HTMLElement;
		await userEvent.click(within(log).getByRole("button", { name: "Show" }));
		const [wokenHead] = canvas.getAllByText(/woken 60 times/);
		if (!wokenHead) throw new Error("the log has no line about the voorman");
		await expect(wokenHead).toBeVisible();
		await expect(canvas.getByText(/4 build workers/)).not.toBeVisible();
		const woken = wokenHead.closest("li");
		if (!woken) throw new Error("the log line has no row");
		await userEvent.click(
			within(woken).getByRole("button", { name: "Details" }),
		);
		await expect(canvas.getByText(/4 build workers/)).toBeVisible();

		await expect(canvas.getByText(/rerun --failed/)).not.toBeVisible();
		await userEvent.click(
			canvas.getAllByRole("button", {
				name: "technical line",
			})[0] as HTMLElement,
		);
		await expect(canvas.getByText(/rerun --failed/)).toBeVisible();
	},
};

export const AllGood: Story = {
	play: async ({ canvasElement, args }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Looks good" }),
		);
		await waitFor(() =>
			expect(args.onReply).toHaveBeenCalledWith("r-today", [], ""),
		);
	},
};

/** A report with nothing in it: no checks, no log, no choices, and one line that says so. */
export const Empty: Story = {
	args: { reports: [EMPTY_REPORT], waitingCount: 0 },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("All green. Nothing to do.")).toBeVisible();
		await expect(canvas.queryByRole("combobox")).toBeNull();
		await expect(canvas.queryByText("Checks last night")).toBeNull();
		await expect(canvas.queryByText(/Night log/)).toBeNull();
		await expect(canvas.queryByText(/Voorman's choices/)).toBeNull();
	},
};

export const Sent: Story = {
	args: { reports: [SENT_REPORT] },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText(/^Sent /)).toBeVisible();
		await expect(canvas.queryByRole("textbox")).toBeNull();
		await userEvent.click(canvas.getAllByRole("button", { name: "Show" })[0]);
		await expect(canvas.queryByRole("button", { name: "React" })).toBeNull();
		await expect(canvas.getByText("turned around")).toBeVisible();
	},
};

export const SessionGone: Story = {
	args: { reports: [UNDELIVERED_REPORT] },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText(/no longer runs/),
		).toBeVisible();
	},
};

/** The answer did not leave: the reason shows in the box and the draft stays. */
export const SendFails: Story = {
	args: {
		onReply: fn(async () => {
			throw new Error("The host service does not answer");
		}),
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const box = canvas.getByRole("textbox", { name: "Your answer" });
		await userEvent.type(box, "merge them");
		await userEvent.click(canvas.getByRole("button", { name: "Send" }));
		await expect(await canvas.findByRole("alert")).toHaveTextContent(
			"The host service does not answer",
		);
		await expect(box).toHaveValue("merge them");
	},
};

export const Narrow: Story = {
	args: { reports: [FULL_SCALE_REPORT], pullRequests: REPORT_PULL_REQUESTS },
	decorators: [
		(Story) => (
			<div className="@container w-[340px] bg-background p-4 text-[13px]">
				<Story />
			</div>
		),
	],
	play: async ({ canvasElement }) => {
		const article = within(canvasElement).getByRole("article");
		const right = article.getBoundingClientRect().right;
		for (const button of within(article).getAllByRole("button")) {
			await expect(button.getBoundingClientRect().right).toBeLessThanOrEqual(
				right + 1,
			);
		}
	},
};

export const NewerReportWhileAnswering: Story = {
	render: function Render(args) {
		const [reports, setReports] = useState(args.reports);
		return (
			<>
				<button
					type="button"
					onClick={() =>
						setReports([
							{
								...FULL_REPORT,
								id: "r-newer",
								title: "Morning report 11 March",
							},
							...reports,
						])
					}
				>
					A newer report arrives
				</button>
				<MorningReport {...args} reports={reports} />
			</>
		);
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.type(
			canvas.getByRole("textbox", { name: "Your answer" }),
			"half an answer",
		);
		await userEvent.click(
			canvas.getByRole("button", { name: "A newer report arrives" }),
		);
		await expect(
			canvas.getByRole("textbox", { name: "Your answer" }),
		).toHaveValue("half an answer");
		await expect(
			canvas.getByRole("article", { name: "Morning report 10 March" }),
		).toBeVisible();
	},
};

const repairOne = fn();

/** Each open PR is one line by where it stands: red with its cause, and the ones that wait on a check. */
export const PullRequestsByWhereTheyStand: Story = {
	args: {
		pullRequests: REPORT_PULL_REQUESTS.map((item) =>
			item.onRepair ? { ...item, onRepair: repairOne } : item,
		),
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText("Red: #503 Notes on a document."),
		).toBeVisible();
		await expect(
			canvas.getByText(/test:unit: 2 tests failed in notes\.test\.ts/),
		).toBeVisible();
		await expect(
			canvas.getByText("Waiting on a check: 2 pull requests."),
		).toBeVisible();
		await expect(canvas.queryByText(/#495/)).toBeNull();
		await userEvent.click(
			canvas.getByRole("button", { name: "Have it fixed" }),
		);
		await expect(repairOne).toHaveBeenCalledTimes(1);
	},
};

/** More than two red PRs are one line that leads to the checks. */
export const ManyRedPullRequests: Story = {
	args: { pullRequests: MANY_RED_PULL_REQUESTS },
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Red: 3 pull requests.")).toBeVisible();
		await userEvent.click(canvas.getByRole("button", { name: "Look" }));
		await expect(args.onShowChecks).toHaveBeenCalledTimes(1);
	},
};

const mergeAll = fn(async () => {});

export const GreenPullRequestsToMerge: Story = {
	args: {
		toMerge: { numbers: [530, 533], onMerge: mergeAll },
		nextRoundAt: Date.parse("2026-03-10T10:30:00Z"),
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText("Green and ready: 2 pull requests (#530 and #533)."),
		).toBeVisible();
		await expect(canvas.getByText(/The voorman merges around/)).toBeVisible();
		await userEvent.click(
			canvas.getByRole("button", { name: "Merge the green PRs (2)" }),
		);
		await expect(
			canvas.getByText("Merge #530 and #533 now, in this order?"),
		).toBeInTheDocument();
		await userEvent.click(canvas.getByRole("button", { name: "Merge" }));
		await expect(mergeAll).toHaveBeenCalledTimes(1);
	},
};
