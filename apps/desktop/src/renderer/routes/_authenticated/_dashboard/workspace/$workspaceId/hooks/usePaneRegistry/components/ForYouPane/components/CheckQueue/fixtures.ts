import type {
	CheckQueueComputer,
	CheckQueueEntry,
	CheckQueueMetricPoint,
	CheckQueueReading,
	CheckQueueStatus,
} from "../../hooks/useCheckQueue";

export const QUEUE_NOW = Date.parse("2026-03-10T11:00:00Z");
const iso = (minutesAgo: number) =>
	new Date(QUEUE_NOW - minutesAgo * 60_000).toISOString();
const isoAhead = (minutes: number) =>
	new Date(QUEUE_NOW + minutes * 60_000).toISOString();

export const ALLOWED_STATUS: CheckQueueStatus = {
	state: "allowed",
	hash: "a".repeat(64),
	commands: {
		read: ["node", "scripts/read-the-check-queue.mjs"],
		move: ["node", "scripts/move-a-check.mjs"],
		cancel: ["node", "scripts/cancel-a-check.mjs"],
		log: ["node", "scripts/show-a-check-log.mjs"],
	},
	canMove: true,
	canCancel: true,
	canShowLog: true,
};

export const ASK_STATUS: CheckQueueStatus = {
	...ALLOWED_STATUS,
	state: "ask",
};

function entry(
	id: string,
	overrides: Partial<CheckQueueEntry> = {},
): CheckQueueEntry {
	return {
		id,
		task: "test:unit",
		label: "unit tests",
		branch: null,
		commit: null,
		worktree: null,
		since: iso(4),
		movable: true,
		cancellable: true,
		estimate: null,
		...overrides,
	};
}

function history(base: number, swing: number): CheckQueueMetricPoint[] {
	return Array.from({ length: 30 }, (_, index) => ({
		at: QUEUE_NOW - (30 - index) * 5_000,
		cpuPercent: Math.max(0, Math.min(100, base + Math.sin(index / 3) * swing)),
		memoryPercent: 55 + Math.cos(index / 5) * 5,
		diskFreeBytes: 48e9 - index * 1e7,
	}));
}

const BUILD_SERVER: CheckQueueComputer = {
	id: "build-server",
	name: "Build server",
	kind: "linux",
	reachable: true,
	error: null,
	measuredAt: iso(0.05),
	hours: null,
	can: ["typecheck", "test:unit", "e2e"],
	metrics: {
		cpuPercent: 72,
		memoryPercent: 58,
		diskFreeBytes: 48e9,
		diskTotalBytes: 160e9,
		loadPerCore: 0.9,
	},
	lanes: [
		{
			id: "heavy-1",
			name: "heavy, place 1",
			running: entry("build-server:100", {
				task: "e2e",
				label: "e2e (8 specs)",
				branch: "example/invoice-export",
				worktree: "invoice-export",
				since: iso(12),
				movable: false,
				cancellable: false,
			}),
			waiting: [
				entry("build-server:200", {
					branch: "example/calendar-sync",
					worktree: "calendar-sync",
					since: iso(9),
					estimate: { startsAt: isoAhead(6), endsAt: isoAhead(14) },
				}),
				entry("build-server:300", {
					task: "ci:local",
					label: "ci:local",
					branch: "example/search-filters",
					worktree: "search-filters",
					since: iso(5),
					estimate: { startsAt: isoAhead(14), endsAt: isoAhead(40) },
				}),
				entry("build-server:400", {
					task: "typecheck",
					label: "typecheck",
					branch: "example/notes-archive",
					since: iso(1),
					cancellable: false,
				}),
			],
		},
	],
	recent: [
		{
			task: "e2e",
			label: "e2e (3 specs)",
			branch: "example/calendar-sync",
			commit: "0123456789",
			outcome: "failed",
			startedAt: iso(48),
			minutes: 21,
			logId: "build-server:e2e-0101.log",
			runId: null,
			attempt: null,
			testedCommit: null,
			pr: null,
			steps: [],
			cause: null,
		},
		{
			task: "test:unit",
			label: "unit tests",
			branch: "example/invoice-export",
			commit: "abcdef0123",
			outcome: "passed",
			startedAt: iso(70),
			minutes: 6.5,
			logId: null,
			runId: null,
			attempt: null,
			testedCommit: null,
			pr: null,
			steps: [],
			cause: null,
		},
	],
};

const OFFICE_MAC: CheckQueueComputer = {
	id: "office-mac",
	name: "Office Mac",
	kind: "macos",
	reachable: true,
	error: null,
	measuredAt: iso(0.1),
	hours: null,
	can: ["test:unit"],
	metrics: {
		cpuPercent: 18,
		memoryPercent: 71,
		diskFreeBytes: 12e9,
		diskTotalBytes: 500e9,
		loadPerCore: 0.2,
	},
	lanes: [
		{
			id: "mac",
			name: "one at a time",
			running: entry("office-mac:500", {
				branch: "example/search-filters",
				since: iso(2),
				movable: false,
				cancellable: false,
			}),
			waiting: [],
		},
	],
	recent: [],
};

const HOME_LAPTOP: CheckQueueComputer = {
	id: "home-laptop",
	name: "Laptop at home",
	kind: "macos",
	reachable: true,
	error: null,
	measuredAt: iso(0.6),
	hours: {
		from: "23:00",
		until: "07:00",
		timezone: "Europe/Amsterdam",
		openNow: false,
	},
	can: ["test:unit"],
	metrics: {
		cpuPercent: 4,
		memoryPercent: 40,
		diskFreeBytes: 210e9,
		diskTotalBytes: 500e9,
		loadPerCore: 0.05,
	},
	lanes: [{ id: "mac", name: "one at a time", running: null, waiting: [] }],
	recent: [],
};

export const GONE_LAPTOP: CheckQueueComputer = {
	...HOME_LAPTOP,
	reachable: false,
	error: "ssh: connect to host timed out",
	measuredAt: iso(14),
	metrics: null,
};

export function readingOf(
	computers: CheckQueueComputer[],
	overrides: Partial<CheckQueueReading> = {},
): CheckQueueReading {
	return {
		snapshot: {
			version: 1,
			measuredAt: iso(0),
			computers,
			dev: { state: "green", commit: "fedcba9876", since: iso(120) },
		},
		readAt: QUEUE_NOW - 2_000,
		error: null,
		history: {
			"build-server": history(65, 15),
			"office-mac": history(20, 8),
			"home-laptop": history(4, 1),
		},
		links: {
			"example/invoice-export": {
				pullRequest: {
					number: 42,
					title: "Export invoices as CSV",
					url: "https://github.com/example/app/pull/42",
					state: "open",
				},
				workspace: { id: "ws-invoices", name: "invoice-export" },
			},
			"example/calendar-sync": {
				pullRequest: {
					number: 57,
					title: "Sync the calendar both ways",
					url: "https://github.com/example/app/pull/57",
					state: "open",
				},
				workspace: null,
			},
		},
		...overrides,
	};
}

export const FULL_QUEUE = readingOf([BUILD_SERVER, OFFICE_MAC, HOME_LAPTOP]);
export const ONE_GONE = readingOf([BUILD_SERVER, OFFICE_MAC, GONE_LAPTOP]);
export const EMPTY_QUEUE = readingOf([
	{
		...BUILD_SERVER,
		lanes: [
			{ id: "heavy-1", name: "heavy, place 1", running: null, waiting: [] },
		],
		recent: [],
	},
	HOME_LAPTOP,
]);
