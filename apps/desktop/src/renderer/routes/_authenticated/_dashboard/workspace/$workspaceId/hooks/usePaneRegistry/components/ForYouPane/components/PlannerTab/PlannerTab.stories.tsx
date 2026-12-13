import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import {
	CALENDAR_PLAN,
	CALENDAR_QUESTIONS,
	INVOICE_PLAN,
	NOOP_PLAN_COMMANDS,
	NOOP_SESSION_ACTIONS,
	NOTES_PLAN,
	NOW,
	SEARCH_PLAN,
	SESSION_ROWS,
} from "../../fixtures";
import type {
	PlannerBoardData,
	PlannerBoardState,
	PlannerModeAnswer,
} from "../../hooks/usePlannerBoard";
import { buildForYouModel } from "../../utils/buildForYouModel";
import { plannerOverviewOf } from "../../utils/plannerOverview";
import { planStatus } from "../../utils/planStatus";
import type { PlanTableEntry } from "../PlanTable";
import {
	ALL_DONE_BOARD,
	BEHIND_BOARD,
	EMERGENCY_STOP_BOARD,
	FILES_UNCHECKED_BOARD,
	HOST_PROJECT,
	OFF_BOARD,
	OLD_DATA_BOARD,
	READ_ONLY_BOARD,
	SILENT_BOARD,
	SIMULATION_BOARD,
	STARTS_PAUSED_BOARD,
	UNTRUSTED_BOARD,
	WITH_NOTE_BOARD,
} from "./fixtures";
import { PlannerTab } from "./PlannerTab";

const MODEL = buildForYouModel(
	[INVOICE_PLAN, CALENDAR_PLAN, SEARCH_PLAN, NOTES_PLAN],
	[],
	[CALENDAR_QUESTIONS],
);

const entriesOf = (rows: typeof SESSION_ROWS): PlanTableEntry[] =>
	MODEL.plans.map((plan) => ({
		model: plan,
		marked: false,
		status: planStatus(plan, rows, false, NOW),
	}));

/** The session of the invoice plan builds. */
const WORKING = entriesOf(
	SESSION_ROWS.map((row) =>
		row.workspaceId === "ws-invoices"
			? { ...row, agentStatus: "working", waitingOn: { kind: "working" } }
			: row,
	),
);
/** The same session lives, but waits quietly for its check. */
const QUIET = entriesOf(SESSION_ROWS);
const NO_SESSIONS = entriesOf([]);

const ready = (
	data: PlannerBoardData,
	unreachable = false,
): PlannerBoardState => ({ kind: "ready", data, unreachable });

const at = (
	board: PlannerBoardState,
	entries = WORKING,
	projectId: string | null = HOST_PROJECT,
) => ({
	board,
	projectId,
	overview: plannerOverviewOf({
		board,
		projectId,
		entries,
		pullRequests: null,
	}),
});

const controls = {
	command: fn(async () => true),
	emergencyStop: fn(async () => true),
	markRead: fn(async () => true),
	setMode: fn(async (): Promise<PlannerModeAnswer> => "changed"),
	restart: fn(async (): Promise<PlannerModeAnswer> => "changed"),
	retry: fn(),
};
const press = fn(async () => true);

const meta = {
	component: PlannerTab,
	decorators: [
		(Story) => (
			<div className="@container w-[1180px] bg-background p-5 text-[13px]">
				<Story />
			</div>
		),
	],
	args: {
		...at(ready(READ_ONLY_BOARD)),
		controls,
		commands: { ...NOOP_PLAN_COMMANDS, press },
		actions: NOOP_SESSION_ACTIONS,
		lookOf: () => null,
		now: NOW,
		recent: null,
		onOpenPlan: fn(),
		onShowChecks: fn(),
	},
} satisfies Meta<typeof PlannerTab>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Watches: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Planner watches")).toBeVisible();
		await expect(canvas.getByText("Running now · 1")).toBeVisible();
		await expect(canvas.getByText("Next · 3")).toBeVisible();
		await expect(
			canvas.getByText("Does not come up by itself · 3"),
		).toBeVisible();
		await userEvent.click(canvas.getByRole("button", { name: /Start now/ }));
		await expect(press).toHaveBeenCalledWith(
			"start",
			expect.objectContaining({ marked: false }),
		);
		await userEvent.click(
			canvas.getByRole("button", {
				name: "Explanation of Index schema, phase 1 · Faster search",
			}),
		);
		await userEvent.click(
			canvas.getByRole("button", { name: "Give priority" }),
		);
		await expect(args.controls.command).toHaveBeenCalledWith({
			kind: "priority-give",
			phaseKey: "billing-app/261201-search-index/F1",
		});
		await userEvent.click(canvas.getByRole("button", { name: "Open plan" }));
		await expect(args.onOpenPlan).toHaveBeenCalledWith(SEARCH_PLAN.key);
	},
};

export const SessionWentQuiet: Story = {
	args: at(ready(READ_ONLY_BOARD), QUIET),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Nothing runs now.")).toBeVisible();
		await expect(
			canvas.getByText(
				"The session is alive, but has said nothing for a while",
			),
		).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: /^Open the terminal of / }),
		).toBeVisible();
	},
};

export const NoSessionOnRunningWork: Story = {
	args: at(ready(READ_ONLY_BOARD), NO_SESSIONS),
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText(
				"The project says it runs, but no session is on it",
			),
		).toBeVisible();
	},
};

export const Off: Story = {
	args: at(ready(OFF_BOARD)),
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("The planner is off")).toBeVisible();
		await expect(canvas.getByText("Running now · 1")).toBeVisible();
		await userEvent.click(
			canvas.getByRole("button", { name: "Turn on: watches" }),
		);
		await expect(args.controls.setMode).toHaveBeenCalledWith("read-only");
	},
};

export const OffAndSetElsewhere: Story = {
	args: {
		...at(ready(OFF_BOARD)),
		controls: {
			...controls,
			setMode: async () => "pinned-by-environment" as const,
		},
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: "Turn on: watches" }),
		);
		await expect(
			await canvas.findByText(/set by an environment variable/),
		).toBeVisible();
	},
};

export const OldData: Story = {
	args: at(ready(OLD_DATA_BOARD)),
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText(/The data of this project is from/),
		).toBeVisible();
		await expect(
			canvas.getByText("no start: the order is uncertain"),
		).toBeVisible();
		await expect(
			canvas.queryByRole("button", { name: /Start now/ }),
		).toBeNull();
		await userEvent.click(
			canvas.getByRole("button", { name: "Look again now" }),
		);
		await expect(args.controls.command).toHaveBeenCalledWith({
			kind: "reassess",
		});
	},
};

export const ScriptNotTrusted: Story = {
	args: at(ready(UNTRUSTED_BOARD)),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText(/You have not trusted this version/),
		).toBeVisible();
		await expect(
			canvas.getByText(/bun run planner:trust billing-app --repo/),
		).toBeVisible();
		await expect(canvas.getByText("Nothing is ready.")).toBeVisible();
	},
};

export const FilesUnknownWhileWatching: Story = {
	args: at(ready(FILES_UNCHECKED_BOARD)),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText(/Files unknown: the planner cannot see/),
		).toBeVisible();
	},
};

export const StandsStill: Story = {
	args: at(ready(SILENT_BOARD)),
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Planner stands still")).toBeVisible();
		await expect(canvas.getByRole("alert")).toHaveTextContent(
			/has done nothing since/,
		);
		await userEvent.click(
			canvas.getByRole("button", { name: "Restart the planner" }),
		);
		await expect(args.controls.restart).toHaveBeenCalled();
	},
};

export const EmergencyStopStillOn: Story = {
	args: at(ready(EMERGENCY_STOP_BOARD)),
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("The emergency stop is on.")).toBeVisible();
		await expect(
			canvas.queryByRole("button", { name: /Start now/ }),
		).toBeNull();
		await userEvent.click(
			canvas.getByRole("button", { name: "Turn the emergency stop off" }),
		);
		await expect(args.controls.emergencyStop).toHaveBeenCalledWith(false);
	},
};

export const StartsPaused: Story = {
	args: at(ready(STARTS_PAUSED_BOARD)),
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("New starts are paused.")).toBeVisible();
		await expect(
			canvas.queryByRole("button", { name: /Start now/ }),
		).toBeNull();
		await userEvent.click(
			canvas.getByRole("button", { name: "Resume new starts" }),
		);
		await expect(args.controls.command).toHaveBeenCalledWith({
			kind: "new-starts-resume",
		});
	},
};

export const NoFreshOrderYet: Story = {
	args: at(ready(BEHIND_BOARD)),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText("The planner has no fresh order yet."),
		).toBeVisible();
		await expect(
			canvas.queryByRole("button", { name: /Start now/ }),
		).toBeNull();
		await expect(
			canvas.getByText("no start: the order is uncertain"),
		).toBeVisible();
	},
};

export const HostDoesNotAnswer: Story = {
	args: at(ready(READ_ONLY_BOARD, true)),
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText("The app gets no answer from the host service."),
		).toBeVisible();
		await expect(
			canvas.queryByRole("button", { name: /Start now/ }),
		).toBeNull();
		await userEvent.click(canvas.getByRole("button", { name: "Try again" }));
		await expect(args.controls.retry).toHaveBeenCalled();
	},
};

export const AnotherProject: Story = {
	args: at(ready(READ_ONLY_BOARD), WORKING, "project-other"),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText("The planner does not read this project."),
		).toBeVisible();
		await expect(canvas.getByText("Running now · 1")).toBeVisible();
		await expect(canvas.queryByText(/^Next · /)).toBeNull();
	},
};

export const Loading: Story = {
	args: at({ kind: "loading" }),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByLabelText("The planner is read…")).toBeVisible();
		await expect(canvas.getByText("Running now · 1")).toBeVisible();
	},
};

export const CouldNotBeRead: Story = {
	args: at({ kind: "error", message: "fetch failed" }),
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByRole("alert")).toHaveTextContent(
			"The planner could not be read.",
		);
		await userEvent.click(canvas.getByRole("button", { name: "Try again" }));
		await expect(args.controls.retry).toHaveBeenCalled();
	},
};

export const HostWithoutPlanner: Story = {
	args: at({ kind: "unsupported" }),
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("This host service has no planner yet."),
		).toBeVisible();
	},
};

export const NothingReady: Story = {
	args: at(ready(ALL_DONE_BOARD), NO_SESSIONS),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Nothing runs now.")).toBeVisible();
		await expect(canvas.getByText("Nothing is ready.")).toBeVisible();
	},
};

export const ProjectLeavesSomethingUnknown: Story = {
	args: at(ready(WITH_NOTE_BOARD)),
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText(/could not tell the planner everything/),
		).toBeVisible();
	},
};

export const Simulation: Story = {
	args: at(ready(SIMULATION_BOARD)),
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getAllByText("Simulation").length).toBeGreaterThan(0);
		await expect(
			canvas.queryByRole("button", { name: "Turn the planner off" }),
		).toBeNull();
		await userEvent.click(canvas.getByRole("button", { name: "Mark as read" }));
		await expect(args.controls.markRead).toHaveBeenCalledWith(
			"ntf_0a1b2c3d4e5f60718293a4b5",
		);
	},
};

export const TurnOff: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: "Turn the planner off" }),
		);
		await userEvent.click(canvas.getByRole("button", { name: "Turn it off" }));
		await expect(args.controls.setMode).toHaveBeenCalledWith("off");
	},
};

export const Narrow: Story = {
	decorators: [
		(Story) => (
			<div className="@container w-[560px] bg-background p-5 text-[13px]">
				<Story />
			</div>
		),
	],
};
