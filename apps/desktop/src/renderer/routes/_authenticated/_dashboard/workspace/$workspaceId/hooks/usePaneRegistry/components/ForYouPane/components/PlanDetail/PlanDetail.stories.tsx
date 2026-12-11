import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ForYouAction } from "renderer/routes/_authenticated/_dashboard/hooks/useForYouActions";
import type { SessionQuestionSet } from "renderer/routes/_authenticated/_dashboard/hooks/useSessionQuestions";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import {
	CALENDAR_PLAN,
	DNS_ACTION,
	DONE_ACTION,
	INVOICE_PLAN,
	MAIL_KEY_ACTION,
	NOTES_PLAN,
	NOW,
	PUBLISH_ACTION,
} from "../../fixtures";
import {
	buildForYouModel,
	type ModelPlan,
	type PlanInput,
} from "../../utils/buildForYouModel";
import { ActionCard } from "../ActionCard";
import { PlanDetail } from "./PlanDetail";

function modelOf(
	plans: PlanInput[],
	actions: ForYouAction[],
	questions: SessionQuestionSet[],
): ModelPlan<ForYouAction, SessionQuestionSet> {
	const [first] = buildForYouModel(plans, actions, questions).plans;
	if (!first) throw new Error("The fixture has no plan");
	return first;
}

const meta = {
	component: PlanDetail,
	decorators: [
		(Story) => (
			<div className="@container w-[1040px] bg-background p-6 text-[13px]">
				<Story />
			</div>
		),
	],
	args: {
		model: modelOf(
			[INVOICE_PLAN],
			[MAIL_KEY_ACTION, DNS_ACTION, PUBLISH_ACTION, DONE_ACTION],
			[],
		),
		projectName: "Billing app",
		onBack: fn(),
		renderAction: (action) => <ActionCard action={action} now={NOW} />,
		renderQuestions: () => null,
	},
} satisfies Meta<typeof PlanDetail>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WaitsOnYou: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: MAIL_KEY_ACTION.title }),
		);
		await waitFor(() =>
			expect(
				canvas
					.getByRole("heading", { name: MAIL_KEY_ACTION.title })
					.closest("article"),
			).toHaveFocus(),
		);
	},
};

export const OnlyRunning: Story = {
	args: { model: modelOf([CALENDAR_PLAN], [], []) },
};

export const NoPhaseFiles: Story = {
	args: { model: modelOf([NOTES_PLAN], [], []) },
};
