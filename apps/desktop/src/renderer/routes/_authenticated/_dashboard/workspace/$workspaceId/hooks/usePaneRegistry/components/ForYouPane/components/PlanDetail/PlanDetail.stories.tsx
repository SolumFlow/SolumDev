import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ForYouAction } from "renderer/routes/_authenticated/_dashboard/hooks/useForYouActions";
import type { SessionQuestionSet } from "renderer/routes/_authenticated/_dashboard/hooks/useSessionQuestions";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import type { SessionRow } from "../../../SessionsPane/utils/deriveSessionRows";
import {
	CALENDAR_PLAN,
	DNS_ACTION,
	DONE_ACTION,
	FINISHED_PLAN,
	INVOICE_PLAN,
	MAIL_KEY_ACTION,
	NOOP_PLAN_COMMANDS,
	NOOP_SESSION_ACTIONS,
	NOTES_PLAN,
	NOW,
	PUBLISH_ACTION,
	SESSION_ROWS,
} from "../../fixtures";
import { buildForYouModel, type PlanInput } from "../../utils/buildForYouModel";
import { planStatus } from "../../utils/planStatus";
import { ActionCard } from "../ActionCard";
import type { PlanTableEntry } from "../PlanTable";
import { PlanDetail } from "./PlanDetail";

const MINUTE = 60_000;

function entryOf(
	plans: PlanInput[],
	actions: ForYouAction[],
	questions: SessionQuestionSet[],
	rows: SessionRow[] = SESSION_ROWS,
): PlanTableEntry {
	const [first] = buildForYouModel(plans, actions, questions).plans;
	if (!first) throw new Error("The fixture has no plan");
	return {
		model: first,
		marked: false,
		status: planStatus(first, rows, false, NOW),
	};
}

const INVOICE_ROW = SESSION_ROWS.find(
	(row) => row.workspaceId === "ws-invoices",
);
if (!INVOICE_ROW) throw new Error("The fixtures have no invoice session");

/** The invoice session waits on two checks: one in the queue, one red, one green. */
const BUSY_INVOICE_ROW: SessionRow = {
	...INVOICE_ROW,
	agentStatus: "idle",
	activity: {
		unreadable: false,
		plan: INVOICE_PLAN.title,
		phase: { current: 4, total: 6 },
		step: "Wait for the e2e run of the mail provider",
		needs: "Add the mail provider key to 1Password",
		isVoorman: false,
		updatedAt: new Date(NOW - 5 * MINUTE).toISOString(),
		staleForMs: null,
	},
	checks: [
		{
			name: "e2e",
			state: "queued",
			position: 6,
			since: new Date(NOW - 35 * MINUTE).toISOString(),
			stale: false,
		},
		{
			name: "test:unit",
			state: "failed",
			position: undefined,
			since: new Date(NOW - 20 * MINUTE).toISOString(),
			detail: "1 failed",
			stale: false,
		},
		{
			name: "typecheck",
			state: "passed",
			position: undefined,
			since: new Date(NOW - 25 * MINUTE).toISOString(),
			stale: false,
		},
	],
};

const BUSY_ROWS = SESSION_ROWS.map((row) =>
	row.workspaceId === "ws-invoices" ? BUSY_INVOICE_ROW : row,
);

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
		entry: entryOf(
			[INVOICE_PLAN],
			[MAIL_KEY_ACTION, DNS_ACTION, PUBLISH_ACTION, DONE_ACTION],
			[],
			BUSY_ROWS,
		),
		commands: NOOP_PLAN_COMMANDS,
		actions: NOOP_SESSION_ACTIONS,
		now: NOW,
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

export const RunningPhaseWithChecks: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText("e2e · place 6 in the queue · waiting 35m"),
		).toBeVisible();
		await expect(canvas.getByText("test:unit failed · 1 failed")).toBeVisible();
		await expect(canvas.getByText("typecheck passed")).toBeVisible();
		await expect(
			canvas.getAllByText("Add the mail provider key to 1Password"),
		).toHaveLength(2);
	},
};

export const JumpToDonePhase: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const details = canvasElement.querySelector("details:not([open])");
		await expect(details).not.toBeNull();
		await userEvent.click(canvas.getByRole("button", { name: /Phase 2/ }));
		await waitFor(() =>
			expect(canvasElement.ownerDocument.activeElement?.textContent).toContain(
				"Email template",
			),
		);
		await expect(details).toHaveAttribute("open");
	},
};

export const SendsOnceThenWaits: Story = {
	args: { commands: { ...NOOP_PLAN_COMMANDS, send: fn(async () => true) } },
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		const look = canvas.getByRole("button", { name: "Look at it" });
		await userEvent.click(look);
		await expect(look).toBeDisabled();
		await expect(args.commands.send).toHaveBeenCalledTimes(1);
	},
};

export const DoneNotCleanedUp: Story = {
	args: { entry: entryOf([FINISHED_PLAN], [], []) },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("button", { name: "Clean up the workspace" }),
		).toBeVisible();
		await expect(
			canvas.getByText(
				"price-lists is in dev; clean up the workspace",
			),
		).toBeVisible();
	},
};

export const OnlyRunning: Story = {
	args: { entry: entryOf([CALENDAR_PLAN], [], []) },
};

export const NoPhaseFiles: Story = {
	args: { entry: entryOf([NOTES_PLAN], [], []) },
};
