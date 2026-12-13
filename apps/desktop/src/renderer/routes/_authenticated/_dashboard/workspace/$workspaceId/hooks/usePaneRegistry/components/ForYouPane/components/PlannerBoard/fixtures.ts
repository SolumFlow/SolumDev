import type { PlannerBoardData } from "../../hooks/usePlannerBoard";

export const NOW = Date.parse("2026-12-13T14:00:00Z");
const MIN = 60_000;

/** demo-001 after two rounds in the simulation: F3 runs, F2 waits on inbox.ts, F1 is in review. */
export const SIMULATION_BOARD: PlannerBoardData = {
	available: true,
	mode: "simulation",
	simulation: true,
	problem: null,
	projectIds: ["sim-crm-test"],
	watchdog: null,
	readAt: NOW,
	schema: { found: 2, expected: 2, fit: "ok" },
	coordinator: {
		running: true,
		thisHost: true,
		holder: "mac:4211:org",
		mode: "simulation",
		generation: 3,
		heartbeatAt: NOW - 20_000,
		expiresAt: NOW + 4 * MIN,
	},
	rounds: {
		lastAt: NOW - MIN,
		lastOkAt: NOW - MIN,
		slots: { most: 5, used: 1, free: 4, proposed: 0, finishPlaceHeld: false },
		capacity: {
			most: 5,
			allowed: "normal",
			percent: 40,
			measuredAt: NOW - 2 * MIN,
			unknown: false,
			band: 0,
		},
		machine: {
			busy: false,
			measuredAt: NOW - MIN,
			freeMemoryPercent: 52,
			load15: 3.1,
		},
	},
	controls: {
		emergencyStop: false,
		newStartsPaused: false,
		pausedPlans: [],
		priorities: [],
	},
	pendingCommands: 0,
	finished: 12,
	projects: [
		{
			projectId: "sim-crm-test",
			snapshotId: "demo-001",
			measuredAt: NOW - MIN,
			readAt: NOW - MIN,
			problem: null,
			problems: [],
			comparison: {
				projectId: "sim-crm-test",
				legacyCandidate: null,
				legacyReason: "file_conflict",
				plannerCandidate: "F3",
				agrees: false,
				decisiveRule: { code: "no-file-overlap", params: { phase: "F3" } },
			},
		},
	],
	phases: [
		{
			key: "sim-crm-test/P/F3",
			projectId: "sim-crm-test",
			planId: "P",
			phaseId: "F3",
			decision: "wait",
			reason: { code: "running", params: { owner: "auto" } },
			wouldBe: null,
			source: "reservation",
			measuredAt: NOW - MIN,
			owner: "auto",
			nextAction: "none",
			nextCheckAt: NOW + MIN,
			group: "running",
			order: null,
			category: "normal",
			about: {
				planTitle: null,
				planPath: "plans/261201-checkout/plan.md",
				phaseNumber: 3,
				phasePath: "plans/261201-checkout/phase-03.md",
				pullRequest: null,
				workspace: null,
			},
			previous: {
				decision: "start",
				reason: { code: "ready", params: { category: "normal" } },
			},
			decidedAt: NOW - MIN,
			changedAt: NOW - MIN,
		},
		{
			key: "sim-crm-test/P/F2",
			projectId: "sim-crm-test",
			planId: "P",
			phaseId: "F2",
			decision: "wait",
			reason: {
				code: "file-overlap",
				params: { file: "inbox.ts", plan: "P", phase: "F1", pr: 101 },
			},
			wouldBe: null,
			source: "snapshot",
			measuredAt: NOW - MIN,
			owner: null,
			nextAction: "wait-for-phase",
			nextCheckAt: NOW + MIN,
			group: "queue",
			order: 1,
			category: "normal",
			about: {
				planTitle: null,
				planPath: "plans/261201-checkout/plan.md",
				phaseNumber: 2,
				phasePath: "plans/261201-checkout/phase-02.md",
				pullRequest: null,
				workspace: null,
			},
			previous: null,
			decidedAt: NOW - 3 * MIN,
			changedAt: NOW - 3 * MIN,
		},
		{
			key: "sim-crm-test/P/F1",
			projectId: "sim-crm-test",
			planId: "P",
			phaseId: "F1",
			decision: "wait",
			reason: { code: "in-review", params: { pr: 101 } },
			wouldBe: null,
			source: "snapshot",
			measuredAt: NOW - MIN,
			owner: null,
			nextAction: "wait-for-review",
			nextCheckAt: NOW + MIN,
			group: "unattended",
			order: null,
			category: "finish",
			about: {
				planTitle: null,
				planPath: "plans/261201-checkout/plan.md",
				phaseNumber: 1,
				phasePath: "plans/261201-checkout/phase-01.md",
				pullRequest: 7,
				workspace: null,
			},
			previous: null,
			decidedAt: NOW - 3 * MIN,
			changedAt: NOW - 3 * MIN,
		},
	],
	reservations: [
		{
			key: "sim-crm-test/P/F3",
			owner: "auto",
			state: "active",
			assignmentId: "asg_3f1c9e0b7a2d4c6e8f0a1b2c",
			createdAt: NOW - MIN,
		},
	],
	incidents: [],
	checks: [],
	notifications: [],
};

export const READ_ONLY_BOARD: PlannerBoardData = {
	...SIMULATION_BOARD,
	mode: "read-only",
	simulation: false,
	projectIds: ["crm-test"],
	reservations: [],
	phases: SIMULATION_BOARD.phases.map((phase) => ({
		...phase,
		key: phase.key.replace("sim-crm-test", "crm-test"),
		projectId: "crm-test",
		...(phase.phaseId === "F3"
			? {
					decision: "start" as const,
					reason: { code: "ready" as const, params: { category: "normal" } },
					group: "queue" as const,
					order: 0,
					nextAction: "register-assignment" as const,
					owner: null,
					previous: null,
				}
			: {}),
	})),
	projects: SIMULATION_BOARD.projects.map((project) => ({
		...project,
		projectId: "crm-test",
	})),
	rounds: {
		...SIMULATION_BOARD.rounds,
		slots: { most: 5, used: 0, free: 5, proposed: 1, finishPlaceHeld: false },
	},
};

export const COORDINATOR_DOWN_BOARD: PlannerBoardData = {
	...SIMULATION_BOARD,
	coordinator: SIMULATION_BOARD.coordinator && {
		...SIMULATION_BOARD.coordinator,
		running: false,
		heartbeatAt: NOW - 14 * MIN,
		expiresAt: NOW - 9 * MIN,
	},
	pendingCommands: 1,
};

export const STALE_SOURCE_BOARD: PlannerBoardData = {
	...SIMULATION_BOARD,
	projectIds: ["sim-crm-test", "sim-verouderd"],
	projects: [
		...SIMULATION_BOARD.projects,
		{
			projectId: "sim-verouderd",
			snapshotId: "demo-001-oud",
			measuredAt: NOW - 45 * MIN,
			readAt: NOW - MIN,
			problem: {
				code: "stale",
				source: "snapshot",
				blocks: ["start", "resume", "reserve"],
				measuredAt: NOW - 45 * MIN,
			},
			problems: [],
			comparison: null,
		},
	],
	phases: [
		...SIMULATION_BOARD.phases,
		{
			key: "sim-verouderd/Q/G1",
			projectId: "sim-verouderd",
			planId: "Q",
			phaseId: "G1",
			decision: "wait",
			reason: {
				code: "stale-measurement",
				params: {
					source: "snapshot",
					measuredAt: NOW - 45 * MIN,
					problem: "stale",
				},
			},
			wouldBe: null,
			source: "snapshot",
			measuredAt: NOW - 45 * MIN,
			owner: null,
			nextAction: "wait-for-source",
			nextCheckAt: NOW + MIN,
			group: "queue",
			order: 2,
			category: "normal",
			about: {
				planTitle: null,
				planPath: "plans/261205-returns/plan.md",
				phaseNumber: 1,
				phasePath: "plans/261205-returns/phase-01.md",
				pullRequest: null,
				workspace: null,
			},
			previous: null,
			decidedAt: NOW - MIN,
			changedAt: NOW - MIN,
		},
	],
};

export const EMERGENCY_STOP_BOARD: PlannerBoardData = {
	...SIMULATION_BOARD,
	controls: { ...SIMULATION_BOARD.controls, emergencyStop: true },
	phases: SIMULATION_BOARD.phases.map((phase) =>
		phase.phaseId === "F2"
			? {
					...phase,
					reason: { code: "emergency-stop", params: {} },
					wouldBe: "start",
					nextAction: "release-emergency-stop",
				}
			: phase,
	),
};

export const WATCHDOG_ALARM_BOARD: PlannerBoardData = {
	...COORDINATOR_DOWN_BOARD,
	watchdog: {
		state: "alarm",
		since: NOW - 6 * MIN,
		missedRounds: 3,
		lastHeartbeatAt: NOW - 14 * MIN,
		holder: "mac:4211:org",
		writtenAt: NOW - 6 * MIN,
	},
	incidents: [
		{
			id: "inc_5c2a91d0e7b34f6a8c1d",
			projectId: "sim-crm-test",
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
			projectId: "sim-crm-test",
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
			projectId: "sim-crm-test",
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

export const TWO_FREE_BOARD: PlannerBoardData = {
	...SIMULATION_BOARD,
	rounds: {
		...SIMULATION_BOARD.rounds,
		slots: { most: 3, used: 1, free: 2, proposed: 2, finishPlaceHeld: false },
	},
	phases: [
		...SIMULATION_BOARD.phases.filter((phase) => phase.phaseId !== "F2"),
		{
			...(SIMULATION_BOARD.phases[1] as PlannerBoardData["phases"][number]),
			decision: "start",
			reason: { code: "ready", params: { category: "normal" } },
			nextAction: "register-assignment",
			order: 0,
		},
		{
			...(SIMULATION_BOARD.phases[1] as PlannerBoardData["phases"][number]),
			key: "sim-crm-test/R/H1",
			planId: "R",
			phaseId: "H1",
			decision: "start",
			reason: { code: "ready", params: { category: "repair" } },
			nextAction: "register-assignment",
			category: "repair",
			order: 1,
		},
	],
};
