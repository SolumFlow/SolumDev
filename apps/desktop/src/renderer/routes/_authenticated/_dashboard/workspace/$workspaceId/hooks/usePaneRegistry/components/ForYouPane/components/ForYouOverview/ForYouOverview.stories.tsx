import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import {
	CALENDAR_ACTION,
	CALENDAR_PLAN,
	CALENDAR_QUESTIONS,
	DNS_ACTION,
	INVOICE_PLAN,
	MAIL_KEY_ACTION,
	NOTES_PLAN,
	NOW,
	PUBLISH_ACTION,
	QUIET_PLAN_ACTIONS,
	QUIET_PLANS,
	SEARCH_PLAN,
} from "../../fixtures";
import { buildForYouModel } from "../../utils/buildForYouModel";
import { ForYouOverview } from "./ForYouOverview";

const ALL_PLANS = [
	INVOICE_PLAN,
	CALENDAR_PLAN,
	SEARCH_PLAN,
	NOTES_PLAN,
	...QUIET_PLANS,
];

const meta = {
	component: ForYouOverview,
	decorators: [
		(Story) => (
			<div className="@container w-[1040px] bg-background p-6 text-[13px]">
				<Story />
			</div>
		),
	],
	args: {
		model: buildForYouModel([SEARCH_PLAN, NOTES_PLAN], [], []),
		now: NOW,
		asOf: { ref: "origin/dev", fetchedAt: NOW - 4 * 60 * 1000 },
		plansState: "ready",
		onOpenPlan: fn(),
		onOpenThing: fn(),
	},
} satisfies Meta<typeof ForYouOverview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NothingWaits: Story = {};

export const Busy: Story = {
	args: {
		model: buildForYouModel(
			ALL_PLANS,
			[
				MAIL_KEY_ACTION,
				DNS_ACTION,
				PUBLISH_ACTION,
				CALENDAR_ACTION,
				...QUIET_PLAN_ACTIONS,
			],
			[CALENDAR_QUESTIONS],
		),
	},
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText(/15 things wait on you in 7 plans/, { selector: "p" }),
		).toBeVisible();
		await userEvent.click(
			canvas.getByRole("button", { name: /Invoice reminders by email/ }),
		);
		await expect(args.onOpenPlan).toHaveBeenCalledWith(INVOICE_PLAN.key);
	},
};

export const OnlyQuestions: Story = {
	args: {
		model: buildForYouModel(
			[CALENDAR_PLAN, SEARCH_PLAN],
			[],
			[CALENDAR_QUESTIONS],
		),
	},
};

export const PlansUnavailable: Story = {
	args: {
		model: buildForYouModel([], [MAIL_KEY_ACTION], []),
		asOf: null,
		plansState: "unavailable",
	},
};
