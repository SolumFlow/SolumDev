import type {
	PlannerBoardControls,
	PlannerBoardData,
	PlannerPhase,
} from "../../hooks/usePlannerBoard";

export const NOW = Date.parse("2026-12-11T15:00:00Z");
const MIN = 60_000;

/** The planner's name for the example project, and the app's own id of it. */
export const PROJECT = "billing-app";
export const HOST_PROJECT = "project-app";

type Reason = PlannerPhase["reason"];

function phase(
	folder: string,
	n: number,
	over: Partial<PlannerPhase> & { reason: Reason },
): PlannerPhase {
	return {
		key: `${PROJECT}/${folder}/F${n}`,
		projectId: PROJECT,
		planId: folder,
		phaseId: `F${n}`,
		decision: "wait",
		wouldBe: null,
		source: `${PROJECT}:snapshot:s-0412`,
		measuredAt: NOW - 2 * MIN,
		owner: null,
		nextAction: "wait-for-phase",
		nextCheckAt: NOW + 3 * MIN,
		group: "queue",
		order: null,
		category: "normal",
		filesUnchecked: false,
		about: {
			planTitle: null,
			planPath: `plans/${folder}/plan.md`,
			phaseNumber: n,
			phasePath: `plans/${folder}/phase-0${n}.md`,
			pullRequest: null,
			workspace: null,
		},
		previous: null,
		decidedAt: NOW - 2 * MIN,
		changedAt: NOW - 30 * MIN,
		...over,
	};
}

const waitsFor = (folder: string, n: number, earlier: number) =>
	phase(folder, n, {
		reason: { code: "depends-on-open-phase", params: { phase: earlier } },
	});

const filesUnknown = (
	folder: string,
	planTitle: string,
	n: number,
	order: number,
): PlannerPhase => {
	const row = phase(folder, n, {
		decision: "needs-review",
		reason: { code: "files-unknown", params: { file: null } },
		nextAction: "decide",
		order,
	});
	return { ...row, about: row.about && { ...row.about, planTitle } };
};

const PHASES: PlannerPhase[] = [
	phase("261209-invoice-reminders", 4, {
		reason: { code: "running", params: { owner: "manual" } },
		owner: "manual",
		nextAction: "none",
		group: "running",
	}),
	waitsFor("261209-invoice-reminders", 5, 4),
	waitsFor("261209-invoice-reminders", 6, 5),
	phase("261205-calendar-sync", 6, {
		reason: { code: "running", params: { owner: "manual" } },
		owner: "manual",
		nextAction: "none",
		group: "running",
	}),
	waitsFor("261205-calendar-sync", 7, 6),
	phase("261201-search-index", 1, {
		decision: "start",
		reason: { code: "ready", params: { category: "normal" } },
		owner: "auto",
		nextAction: "register-assignment",
		order: 1,
	}),
	waitsFor("261201-search-index", 2, 1),
	waitsFor("261201-search-index", 3, 2),
	filesUnknown("261203-export-csv", "Export invoices to CSV", 1, 2),
	filesUnknown("261204-audit-log", "Audit log for admins", 2, 3),
	phase("261130-meeting-notes", 1, {
		reason: { code: "plan-paused", params: {} },
		nextAction: "resume-plan",
	}),
];

/** The planner watches the example project: one phase can start, two need a decision, one plan is paused. */
export const READ_ONLY_BOARD: PlannerBoardData = {
	available: true,
	mode: "read-only",
	simulation: false,
	problem: null,
	projectIds: [PROJECT],
	hostProjects: { [PROJECT]: HOST_PROJECT },
	watchdog: null,
	readAt: NOW,
	schema: { found: 2, expected: 2, fit: "ok" },
	coordinator: {
		running: true,
		thisHost: true,
		holder: "mac:4211:org",
		mode: "read-only",
		generation: 3,
		heartbeatAt: NOW - 20_000,
		expiresAt: NOW + 4 * MIN,
	},
	rounds: {
		lastAt: NOW - 2 * MIN,
		lastOkAt: NOW - 2 * MIN,
		fresh: true,
		slots: { most: 3, used: 1, free: 2, proposed: 1, finishPlaceHeld: false },
		capacity: {
			most: 3,
			allowed: "normal",
			percent: 72,
			measuredAt: NOW - 5 * MIN,
			unknown: false,
			band: 1,
		},
		machine: {
			busy: false,
			measuredAt: NOW - 2 * MIN,
			freeMemoryPercent: 52,
			load15: 3.1,
		},
	},
	controls: {
		emergencyStop: false,
		newStartsPaused: false,
		pausedPlans: [`${PROJECT}/261130-meeting-notes`],
		priorities: [],
	},
	pendingCommands: 0,
	finished: 12,
	projects: [
		{
			projectId: PROJECT,
			snapshotId: "s-0412",
			measuredAt: NOW - 2 * MIN,
			readAt: NOW - 2 * MIN,
			problem: null,
			problems: [],
			comparison: null,
		},
	],
	phases: PHASES,
	reservations: [],
	incidents: [],
	checks: [],
	notifications: [],
};

const withProblem = (
	code: NonNullable<PlannerBoardData["projects"][number]["problem"]>["code"],
	blocks: ("start" | "resume" | "reserve" | "monitor")[],
	count?: number,
): PlannerBoardData["projects"] => [
	{
		projectId: PROJECT,
		snapshotId: "s-0412",
		measuredAt: NOW - 40 * MIN,
		readAt: NOW - 2 * MIN,
		problem: null,
		problems: [
			{
				code,
				source: "producer",
				blocks,
				measuredAt: NOW - 2 * MIN,
				...(count === undefined ? {} : { count }),
			},
		],
		comparison: null,
	},
];

export const OFF_BOARD: PlannerBoardData = {
	available: true,
	mode: "off",
	simulation: false,
	problem: null,
	projectIds: [],
	hostProjects: {},
	watchdog: null,
	readAt: NOW,
	schema: null,
	coordinator: null,
	rounds: {
		lastAt: null,
		lastOkAt: null,
		fresh: false,
		slots: null,
		capacity: null,
		machine: null,
	},
	controls: {
		emergencyStop: false,
		newStartsPaused: false,
		pausedPlans: [],
		priorities: [],
	},
	pendingCommands: 0,
	projects: [],
	phases: [],
	finished: 0,
	reservations: [],
	incidents: [],
	checks: [],
	notifications: [],
};

/** The last read of the project took too long: the planner shows its answer of forty minutes ago. */
export const OLD_DATA_BOARD: PlannerBoardData = {
	...READ_ONLY_BOARD,
	projects: withProblem("timeout", ["start", "resume", "reserve"]),
};

/** Nobody trusted a version of the project's script, so nothing of it was read. */
export const UNTRUSTED_BOARD: PlannerBoardData = {
	...READ_ONLY_BOARD,
	rounds: { ...READ_ONLY_BOARD.rounds, slots: null, capacity: null },
	finished: 0,
	projects: [
		{
			projectId: PROJECT,
			snapshotId: null,
			measuredAt: null,
			readAt: NOW - 2 * MIN,
			problem: {
				code: "untrusted-version",
				source: "producer",
				blocks: ["start", "resume", "reserve", "monitor"],
				measuredAt: null,
			},
			problems: [],
			comparison: null,
		},
	],
	phases: [],
};

/** The coordinator stopped answering thirty-eight minutes ago. */
export const SILENT_BOARD: PlannerBoardData = {
	...READ_ONLY_BOARD,
	coordinator: READ_ONLY_BOARD.coordinator && {
		...READ_ONLY_BOARD.coordinator,
		running: false,
		heartbeatAt: NOW - 38 * MIN,
		expiresAt: NOW - 33 * MIN,
	},
	rounds: {
		...READ_ONLY_BOARD.rounds,
		lastAt: NOW - 38 * MIN,
		lastOkAt: NOW - 38 * MIN,
		fresh: false,
	},
};

/** Turned on a moment ago after three days off: its first round is not done. */
export const BEHIND_BOARD: PlannerBoardData = {
	...READ_ONLY_BOARD,
	rounds: {
		...READ_ONLY_BOARD.rounds,
		lastAt: NOW - MIN,
		lastOkAt: NOW - 3 * 24 * 60 * MIN,
		fresh: false,
	},
};

/** What the planner would start, held back by a control of the user. */
const heldBack = (
	code: "emergency-stop" | "new-starts-paused",
	nextAction: PlannerPhase["nextAction"],
): PlannerPhase[] =>
	PHASES.map((item) =>
		item.decision === "start"
			? {
					...item,
					decision: "wait",
					reason: { code, params: {} },
					wouldBe: "start",
					nextAction,
				}
			: item,
	);

/** An emergency stop from an earlier simulation is still on. */
export const EMERGENCY_STOP_BOARD: PlannerBoardData = {
	...READ_ONLY_BOARD,
	controls: { ...READ_ONLY_BOARD.controls, emergencyStop: true },
	phases: heldBack("emergency-stop", "release-emergency-stop"),
};

/** The user paused new starts: the planner sets the order and marks nothing as ready. */
export const STARTS_PAUSED_BOARD: PlannerBoardData = {
	...READ_ONLY_BOARD,
	controls: { ...READ_ONLY_BOARD.controls, newStartsPaused: true },
	phases: heldBack("new-starts-paused", "resume-new-starts"),
};

/** The planner only watches and offers a start although it cannot see which files the phase touches. */
export const FILES_UNCHECKED_BOARD: PlannerBoardData = {
	...READ_ONLY_BOARD,
	phases: PHASES.map((item) =>
		item.decision === "start" ? { ...item, filesUnchecked: true } : item,
	),
};

/** A project that cannot say which pull requests the planner may watch. */
export const WITH_NOTE_BOARD: PlannerBoardData = {
	...READ_ONLY_BOARD,
	projects: withProblem("pull-requests-unwatched", ["monitor"], 27),
};

/** Nothing is open: every phase the planner knows is finished. */
export const ALL_DONE_BOARD: PlannerBoardData = {
	...READ_ONLY_BOARD,
	controls: { ...READ_ONLY_BOARD.controls, pausedPlans: [] },
	rounds: {
		...READ_ONLY_BOARD.rounds,
		slots: { most: 3, used: 0, free: 3, proposed: 0, finishPlaceHeld: false },
	},
	finished: 23,
	phases: [],
};

/** Example projects of the simulation; no project of the app is behind them. */
export const SIMULATION_BOARD: PlannerBoardData = {
	...READ_ONLY_BOARD,
	mode: "simulation",
	simulation: true,
	projectIds: ["example-shop"],
	hostProjects: {},
	coordinator: READ_ONLY_BOARD.coordinator && {
		...READ_ONLY_BOARD.coordinator,
		mode: "simulation",
	},
	controls: { ...READ_ONLY_BOARD.controls, pausedPlans: [] },
	projects: [
		{
			projectId: "example-shop",
			snapshotId: "demo-001",
			measuredAt: NOW - MIN,
			readAt: NOW - MIN,
			problem: null,
			problems: [],
			comparison: null,
		},
	],
	phases: [
		{
			...phase("checkout", 3, {
				reason: { code: "running", params: { owner: "auto" } },
				owner: "auto",
				nextAction: "none",
				group: "running",
			}),
			key: "example-shop/P/F3",
			projectId: "example-shop",
			planId: "P",
			about: {
				planTitle: "Checkout in one page",
				planPath: null,
				phaseNumber: 3,
				phasePath: null,
				pullRequest: null,
				workspace: null,
			},
		},
		{
			...phase("checkout", 2, {
				reason: {
					code: "file-overlap",
					params: { file: "inbox.ts", plan: "P", phase: "F1", pr: 101 },
				},
				order: 1,
			}),
			key: "example-shop/P/F2",
			projectId: "example-shop",
			planId: "P",
			about: {
				planTitle: "Checkout in one page",
				planPath: null,
				phaseNumber: 2,
				phasePath: null,
				pullRequest: null,
				workspace: null,
			},
		},
	],
	incidents: [
		{
			id: "inc_5c2a91d0e7b34f6a8c1d",
			projectId: "example-shop",
			state: "open",
			failingStep: "install",
			numbers: [211, 212, 214, 215],
			cause: "unknown",
			occurrence: 1,
			openedAt: NOW - 40 * MIN,
			resolvedAt: null,
			diagnosis: "started",
			data: { errorSignature: "ENOSPC: no space left on device, write" },
		},
	],
	checks: [
		{
			projectId: "example-shop",
			number: 207,
			verdict: "stuck-in-queue",
			verdictSince: NOW - 120 * MIN,
			waitedMs: 120 * MIN,
			headSha: "7".repeat(40),
			testedBaseSha: null,
			data: { failingStep: null, errorSignature: null },
		},
	],
	notifications: [
		{
			id: "ntf_0a1b2c3d4e5f60718293a4b5",
			projectId: "example-shop",
			kind: "repair-decision",
			subject: "pr-203",
			headSha: null,
			occurrence: 1,
			isAction: true,
			params: { number: 203, failedAttempts: 2 },
			createdAt: NOW - 10 * MIN,
			deliveredAt: NOW - 10 * MIN,
			readAt: null,
		},
	],
};

export const NOOP_PLANNER_CONTROLS: PlannerBoardControls = {
	command: async () => true,
	emergencyStop: async () => true,
	markRead: async () => true,
	setMode: async () => "changed",
	restart: async () => "changed",
	retry: () => {},
};
