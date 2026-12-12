import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps } from "react";
import { expect, fn, userEvent, within } from "storybook/test";
import { PullRequestActionsProvider } from "../../providers/PullRequestActionsProvider";
import {
	type PhasePullRequestInput,
	pullRequestStatus,
} from "../../utils/phaseStatus";
import { PullRequestLine } from "./PullRequestLine";

const NOW = Date.parse("2026-12-12T12:00:00Z");
const HEAD = "bbce834aa1";

function pr(
	extra: Partial<NonNullable<PhasePullRequestInput["detail"]>> = {},
	phases = [13],
): PhasePullRequestInput {
	return {
		number: 503,
		repo: "example/platform",
		phases,
		confirmed: true,
		detail: {
			title: "Comments on a quote",
			url: "https://github.com/example/platform/pull/503",
			state: "open",
			isDraft: false,
			headSha: HEAD,
			headBranch: "comments",
			reviewDecision: null,
			checks: [],
			mergedAt: null,
			lastFetchedAt: NOW - 5 * 60_000,
			...extra,
		},
	};
}

const failedAttempt = {
	label: "PR #503",
	branch: "comments",
	commit: HEAD,
	outcome: "failed" as const,
	startedAt: "2026-12-12T10:48:00Z",
	logId: null,
	pr: 503,
	steps: [
		{
			name: "typecheck",
			outcome: "passed" as const,
			minutes: 3,
			firstError: null,
		},
		{
			name: "e2e part 1 of 3",
			outcome: "failed" as const,
			minutes: 1,
			firstError: "could not start: port 5400 in use",
		},
	],
	computer: "Test server",
	reachable: true,
	measuredAt: "2026-12-12T11:59:00Z",
};

const RED = pullRequestStatus(
	pr({ checks: [{ name: "local / pr", status: "failure", url: null }] }),
	{
		attempts: [
			failedAttempt,
			{
				...failedAttempt,
				outcome: "passed",
				commit: "a1b2c3d4e5",
				startedAt: "2026-12-11T09:00:00Z",
				steps: [],
			},
		],
		live: [],
	},
);

const meta = {
	component: PullRequestLine,
	decorators: [
		(Story) => (
			<div className="bg-card p-6 text-[13px]">
				<Story />
			</div>
		),
	],
	args: { pr: RED, now: NOW },
} satisfies Meta<typeof PullRequestLine>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FailedStep: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText("e2e part 1 of 3: could not start: port 5400 in use"),
		).toBeInTheDocument();
		await expect(canvas.getByText("local / pr")).toBeInTheDocument();
	},
};

export const PlanLevelWithHistory: Story = {
	args: { showPhases: true },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("1 earlier result"),
		).toBeInTheDocument();
	},
};

export const RetryRunsOnAnUnreachableComputer: Story = {
	args: {
		pr: pullRequestStatus(pr(), {
			attempts: [failedAttempt],
			live: [
				{
					label: "PR #503",
					branch: "comments",
					commit: HEAD,
					state: "running",
					computer: "Test server",
					reachable: false,
					measuredAt: "2026-12-12T11:40:00Z",
				},
			],
		}),
	},
};

export const ReadyToMerge: Story = {
	args: {
		pr: pullRequestStatus(
			pr({ checks: [{ name: "ci", status: "success", url: null }] }, [4, 8]),
			{ attempts: [], live: [] },
		),
		showPhases: true,
	},
};

export const Merged: Story = {
	args: {
		pr: pullRequestStatus(pr({ state: "merged", mergedAt: NOW }), {
			attempts: [],
			live: [],
		}),
	},
};

export const NotLinked: Story = {
	args: {
		pr: {
			...pullRequestStatus(pr(), { attempts: [], live: [] }),
			confirmed: false,
			phases: [],
		},
		showPhases: true,
	},
};

const queueFailure = {
	...failedAttempt,
	task: "ci:local",
	logId: "test-server:ci-503-1.log",
};

const RED_IN_QUEUE = pullRequestStatus(pr(), {
	attempts: [queueFailure],
	live: [],
});

const REPAIRED = pullRequestStatus(pr({ headSha: "ccce8342bb" }), {
	attempts: [queueFailure],
	live: [],
});

type ProviderProps = Omit<
	ComponentProps<typeof PullRequestActionsProvider>,
	"children"
>;

const askVoorman = fn(async () => true);
const retestInQueue = fn(async () => true);

function withActions(overrides: Partial<ProviderProps> = {}) {
	const props: ProviderProps = {
		sessions: [],
		requests: [],
		retests: [],
		round: null,
		now: NOW,
		voormanAlive: true,
		canRetestLocally: true,
		askVoorman,
		retestInQueue,
		openLog: fn(),
		lookOf: () => ({ color: "orange", emoji: "🔧", closed: false }),
		...overrides,
	};
	return [
		(Story: () => React.JSX.Element) => (
			<PullRequestActionsProvider {...props}>
				<Story />
			</PullRequestActionsProvider>
		),
	];
}

export const RepairOffered: Story = {
	args: { pr: RED_IN_QUEUE },
	decorators: withActions(),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const buttons = canvas.getAllByRole("button");
		await expect(buttons.map((button) => button.textContent)).toEqual([
			"Full log",
			"Let it be repaired",
			"Test again",
		]);
		await userEvent.click(
			canvas.getByRole("button", { name: "Let it be repaired" }),
		);
		await expect(askVoorman).toHaveBeenCalledWith("repair", {
			pr: 503,
			repo: "example/platform",
			head: HEAD,
		});
	},
};

export const RepairWithoutVoorman: Story = {
	args: { pr: RED_IN_QUEUE },
	decorators: withActions({ voormanAlive: false }),
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button", { name: "Let it be repaired" }),
		).toBeDisabled();
	},
};

export const BeingRepaired: Story = {
	args: { pr: RED_IN_QUEUE },
	decorators: withActions({
		sessions: [
			{
				workspaceId: "ws-fix",
				terminalId: "t-fix",
				name: "comments-fix",
				state: "fixing",
				ref: { kind: "pr", id: "503" },
				step: "Frees port 5400 before the e2e run",
			},
		],
	}),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Being repaired")).toBeInTheDocument();
		await expect(
			canvas.queryByRole("button", { name: "Test again" }),
		).toBeNull();
	},
};

export const RepairedTestCurrentVersion: Story = {
	args: { pr: REPAIRED },
	decorators: withActions({
		requests: [
			{
				id: "request-1",
				kind: "repair",
				target: { pr: 503 },
				status: "done",
				requestedAt: NOW - 30 * 60_000,
			},
		],
	}),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Repaired, test again")).toBeInTheDocument();
		await userEvent.click(
			canvas.getByRole("button", { name: "Test current version (ccce834)" }),
		);
		await expect(retestInQueue).toHaveBeenCalledWith({
			replaces: "test-server:ci-503-1.log",
			task: "ci:local",
			commit: "ccce8342bb",
		});
	},
};

export const RetestDidNotStart: Story = {
	args: { pr: RED_IN_QUEUE },
	decorators: withActions({
		retests: [
			{
				requestId: "request-2",
				task: "ci:local",
				commit: HEAD,
				replaces: "test-server:ci-503-1.log",
				at: NOW - 60_000,
				status: "unknown",
				message: "The command took too long",
			},
		],
	}),
};

const GREEN = pullRequestStatus(
	pr({ checks: [{ name: "ci", status: "success", url: null }] }),
	{ attempts: [], live: [] },
);

const yes = (name: "checks" | "review" | "no-rerun") => ({
	name,
	value: "yes" as const,
	reason: null,
});

const ROUND = {
	roundAt: "2026-12-12T11:50:00Z",
	nextRoundAt: "2026-12-12T12:20:00Z",
	pullRequests: [
		{
			number: 503,
			repo: "example/platform",
			head: HEAD,
			conditions: [yes("checks"), yes("review"), yes("no-rerun")],
			conflict: null,
			measuredAt: "2026-12-12T11:50:00Z",
		},
	],
};

const askToMerge = fn(async () => true);

export const MergeWithConfirmation: Story = {
	args: { pr: GREEN },
	decorators: withActions({ round: ROUND, askVoorman: askToMerge }),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Ready to merge")).toBeInTheDocument();
		await userEvent.click(canvas.getByRole("button", { name: "Merge" }));
		await expect(canvas.getByText("Merge #503 now?")).toBeInTheDocument();
		await userEvent.click(canvas.getByRole("button", { name: "Merge" }));
		await expect(askToMerge).toHaveBeenCalledWith(
			"merge",
			{ pr: 503, repo: "example/platform", head: HEAD },
			[],
		);
	},
};

export const WaitsForMergeWithReason: Story = {
	args: { pr: GREEN },
	decorators: withActions({
		round: {
			...ROUND,
			pullRequests: [
				{
					...ROUND.pullRequests[0],
					conditions: [
						yes("checks"),
						{
							name: "review",
							value: "no",
							reason: "the review covers bbce830, not the head",
						},
						yes("no-rerun"),
					],
				},
			],
		},
	}),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText(
				"Waits for merge · not yet: the review covers bbce830, not the head",
			),
		).toBeInTheDocument();
		await expect(canvas.queryByRole("button", { name: "Merge" })).toBeNull();
	},
};

export const MergeNotPossibleHere: Story = {
	args: { pr: GREEN },
	decorators: withActions(),
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("Merging cannot be done here yet."),
		).toBeInTheDocument();
	},
};
