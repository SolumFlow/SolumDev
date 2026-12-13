import type {
	CheckQueueComputer,
	CheckQueueEntry,
	CheckQueueMetricPoint,
	CheckQueueReading,
	CheckQueueStatus,
} from "../../hooks/useCheckQueue";
import {
	type PhasePullRequestInput,
	pullRequestStatus,
} from "../../utils/phaseStatus";
import type { OpenPullRequest } from "./components/OpenPullRequests";
import type { SharedCause } from "./utils/sharedCausesOf";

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

const REPO = "example/shop";
const headOf = (number: number) => `c0ffee${number}a1`;

function openPullRequest(
	number: number,
	title: string,
	phases: number[],
	detail: Partial<NonNullable<PhasePullRequestInput["detail"]>> = {},
) {
	return pullRequestStatus(
		{
			number,
			repo: REPO,
			phases,
			confirmed: true,
			detail: {
				title,
				url: `https://github.com/${REPO}/pull/${number}`,
				state: "open",
				isDraft: false,
				headSha: headOf(number),
				reviewDecision: null,
				checks: [],
				mergedAt: null,
				lastFetchedAt: QUEUE_NOW - 5 * 60_000,
				...detail,
			},
		},
		{ attempts: [], live: [] },
	);
}

const red = [{ name: "ci", status: "failure", url: null }];
const green = [{ name: "ci", status: "success", url: null }];

const row = (
	pr: OpenPullRequest["pr"],
	planKey: string,
	planTitle: string,
	canMerge = false,
): OpenPullRequest => ({
	pr,
	planKey,
	planTitle,
	canMerge,
	sharedCause: false,
});

export const GREEN_PULL_REQUEST = openPullRequest(
	38,
	"Search in the customer list",
	[1],
	{ checks: green },
);

/** Green first in the list on purpose: the tab sorts red to the top. */
export const OPEN_PULL_REQUESTS: OpenPullRequest[] = [
	row(GREEN_PULL_REQUEST, "customer-search", "Customer search", true),
	row(
		openPullRequest(47, "Bulk edit of prices", [2], {
			checks: [{ name: "ci", status: "pending", url: null }],
		}),
		"price-list",
		"Price list",
	),
	row(
		openPullRequest(36, "Address check at checkout", [5], {
			checks: green,
			reviewDecision: "CHANGES_REQUESTED",
		}),
		"checkout",
		"Checkout",
	),
	row(
		openPullRequest(45, "Late fee on a reminder", [4], { checks: red }),
		"reminder-mails",
		"Reminder mails",
	),
	row(
		openPullRequest(41, "Invoice export to CSV", [3], { checks: red }),
		"invoice-export",
		"Invoice export",
	),
	row(
		openPullRequest(
			44,
			"Reminder mails in the language of the customer",
			[2, 3],
			{ checks: red },
		),
		"reminder-mails",
		"Reminder mails",
	),
];

export const SHARED_CAUSE: SharedCause = {
	id: "inc_example",
	numbers: [41, 44, 45],
	failingStep: "unit",
	errorSignature: "Test timed out in 5000ms",
	cause: null,
	openedAt: QUEUE_NOW - 52 * 60_000,
	diagnosis: "started",
};

export const PULL_REQUESTS_ON_ONE_CAUSE: OpenPullRequest[] =
	OPEN_PULL_REQUESTS.map((item) => ({
		...item,
		sharedCause: SHARED_CAUSE.numbers.includes(item.pr.number),
	}));

const yes = (name: "checks" | "review" | "no-rerun") => ({
	name,
	value: "yes" as const,
	reason: null,
});

/** The voorman's round in which the green PR may merge. */
export const VOORMAN_ROUND = {
	roundAt: new Date(QUEUE_NOW - 10 * 60_000).toISOString(),
	nextRoundAt: new Date(QUEUE_NOW + 20 * 60_000).toISOString(),
	pullRequests: [
		{
			number: GREEN_PULL_REQUEST.number,
			repo: REPO,
			head: headOf(GREEN_PULL_REQUEST.number),
			conditions: [yes("checks"), yes("review"), yes("no-rerun")],
			conflict: null,
			measuredAt: new Date(QUEUE_NOW - 10 * 60_000).toISOString(),
		},
	],
};
