import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import {
	EARLIER_REPORT,
	EMPTY_REPORT,
	FULL_REPORT,
	REPORT_PLANS,
	REPORT_PULL_REQUESTS,
	REPORT_WAITING,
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
		waiting: REPORT_WAITING,
		plans: REPORT_PLANS,
		onShowWaiting: fn(),
		onMarkRead: fn(async () => {}),
		onReply: fn(async () => ({ delivered: true })),
	},
} satisfies Meta<typeof MorningReport>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Full: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		for (const name of [
			/Morning report from/,
			/Waiting on you · 2/,
			/Merged to dev · 1/,
			"Voorman's choices",
			"Plans",
		]) {
			await expect(canvas.getByRole("heading", { name })).toBeVisible();
		}
		await expect(canvas.getByText("What is needed")).toBeVisible();
		await expect(args.onMarkRead).toHaveBeenCalledWith("r-today");
		await expect(canvas.getByText("Search filters")).toBeVisible();
		await expect(canvas.queryByText("Notes archive")).toBeNull();
		await userEvent.click(
			canvas.getAllByRole("button", { name: "React" })[4] as HTMLElement,
		);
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

export const Empty: Story = {
	args: { reports: [EMPTY_REPORT], waiting: [], plans: [] },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Nothing to report.")).toBeVisible();
		await expect(canvas.queryByRole("combobox")).toBeNull();
		await expect(canvas.queryByText("Voorman's choices")).toBeNull();
	},
};

export const Sent: Story = {
	args: { reports: [SENT_REPORT] },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText(/^Sent /)).toBeVisible();
		await expect(canvas.queryByRole("textbox")).toBeNull();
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

export const Narrow: Story = {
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

const repairAll = fn(async () => {});

export const RedPullRequestsToRepair: Story = {
	args: { toRepair: { count: 2, onRepair: repairAll } },
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", {
				name: "Have the red PRs fixed (2)",
			}),
		);
		await expect(repairAll).toHaveBeenCalledTimes(1);
	},
};

const mergeAll = fn(async () => {});

export const GreenPullRequestsToMerge: Story = {
	args: { toMerge: { numbers: [530, 533], onMerge: mergeAll } },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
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

const repairOne = fn();

export const OpenPullRequests: Story = {
	args: {
		pullRequests: REPORT_PULL_REQUESTS.map((item) =>
			item.onRepair ? { ...item, onRepair: repairOne } : item,
		),
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("heading", { name: "Open PRs · 4" }),
		).toBeVisible();
		await expect(canvas.queryByText("Already in dev")).toBeNull();
		await expect(canvas.getByText("green, ready to merge")).toBeVisible();
		await expect(canvas.getByText(/phases 4/)).toBeVisible();
		const [fix] = canvas.getAllByRole("button", { name: "Have it fixed" });
		if (!fix) throw new Error("a repair button on the red PR");
		await userEvent.click(fix);
		await expect(repairOne).toHaveBeenCalledTimes(1);
	},
};
