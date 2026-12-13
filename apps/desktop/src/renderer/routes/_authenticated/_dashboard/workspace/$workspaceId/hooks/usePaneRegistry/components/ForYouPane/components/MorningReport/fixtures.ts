import type { SessionReport } from "../../hooks/useSessionReports";
import type { ReportPullRequest } from "./MorningReport";

export const REPORT_NOW = Date.parse("2026-03-10T10:05:00Z");

const base: SessionReport = {
	id: "r-today",
	key: "morning-2026-03-10",
	version: 1,
	kind: "morning",
	title: "Morning report 10 March",
	period: { from: "2026-03-09T21:00:00Z", until: "2026-03-10T09:00:00Z" },
	summary: "Two plans moved on, one check failed, dev is green.",
	sections: {
		release: [
			{
				text: "dev is green at 0a1b2c3d and ready for a release",
				detail: null,
				link: null,
			},
		],
		cleanedUp: [{ text: "3 workspaces archived", detail: null, link: null }],
		night: [
			{
				text: "Test night: 14 checks on 2 computers",
				detail: "from 23:10 until 05:40",
				link: null,
			},
		],
		checks: [
			{
				name: "e2e",
				branch: "example/invoice-export",
				pr: 42,
				outcome: "passed",
				minutes: 38,
				computer: "Build server",
				log: null,
			},
			{
				name: "test:unit",
				branch: "example/calendar-sync",
				pr: null,
				outcome: "failed",
				minutes: 6,
				computer: "Office Mac",
				log: "https://example.com/logs/unit",
			},
		],
		merged: [
			{
				pr: 42,
				title: "Export invoices as CSV",
				url: "https://github.com/example/app/pull/42",
				mergedAt: "2026-03-10T02:14:00Z",
				branch: "example/invoice-export",
			},
		],
		plans: [
			{
				planKey: "plans/invoice-export",
				title: "Invoice export",
				from: "in progress 7/10",
				to: "completed",
				note: null,
			},
			{
				planKey: "plans/calendar-sync",
				title: "Calendar sync",
				from: "2/6",
				to: "4/6",
				note: "waits on a check",
			},
		],
		decisions: [
			{
				id: "d-1",
				text: "I put Calendar sync before Search filters",
				issue: null,
				undo: "Search filters goes first again",
			},
			{
				id: "d-2",
				text: "I archived two workspaces that were merged",
				issue: null,
				undo: null,
			},
		],
	},
	projectId: "p-1",
	workspaceId: "ws-foreman",
	terminalId: "t-foreman",
	createdBy: "voorman",
	createdAt: REPORT_NOW - 65 * 60_000,
	updatedAt: REPORT_NOW - 65 * 60_000,
	readAt: null,
	reply: null,
	sessionActive: true,
};

export const FULL_REPORT = base;

export const EARLIER_REPORT: SessionReport = {
	...base,
	id: "r-yesterday",
	key: "morning-2026-03-09",
	title: "Morning report 9 March",
	createdAt: base.createdAt - 24 * 60 * 60_000,
	readAt: base.createdAt - 23 * 60 * 60_000,
	reply: {
		text: "",
		undo: [],
		at: base.createdAt - 23 * 60 * 60_000,
		delivered: true,
	},
};

export const EMPTY_REPORT: SessionReport = {
	...base,
	id: "r-empty",
	summary: null,
	period: null,
	sections: {
		release: [],
		cleanedUp: [],
		night: [],
		checks: [],
		merged: [],
		plans: [],
		decisions: [],
	},
};

export const SENT_REPORT: SessionReport = {
	...base,
	readAt: REPORT_NOW - 10 * 60_000,
	reply: {
		text: "About PR #42: well done",
		undo: ["d-1"],
		at: REPORT_NOW - 9 * 60_000,
		delivered: true,
	},
};

export const UNDELIVERED_REPORT: SessionReport = {
	...SENT_REPORT,
	sessionActive: false,
	reply: {
		text: "Fine",
		undo: [],
		at: REPORT_NOW - 9 * 60_000,
		delivered: false,
	},
};

type Check = SessionReport["sections"]["checks"][number];

const run = (
	name: string,
	outcome: Check["outcome"],
	pr: number | null,
	extra: Partial<Check> = {},
): Check => ({
	name,
	branch: pr ? `example/change-${pr}` : "dev",
	pr,
	outcome,
	minutes: null,
	computer: "Build server",
	log: null,
	...extra,
});

/** A night on the scale of a real project: 86 runs of which the report lists 50, with long lines and the short versions a writer can add. */
export const FULL_SCALE_REPORT: SessionReport = {
	...base,
	id: "r-full-scale",
	summary:
		"Nothing new went to dev last night. Six pull requests are green and reviewed, but wait since 05:30 for a free runner: all four heavy runners are held by pull requests that ran into the time limit of the unit tests. The wider limit is on dev now and is measured on the next round.",
	sections: {
		...base.sections,
		release: [
			{
				text: "dev is not green on 0a1b2c3d: ci, speed and checks failed. It is not ready for a release.",
				short: "dev is not green and not ready for a release.",
				detail: null,
				link: null,
			},
		],
		night: [
			{
				text: "The voorman was woken 60 times and acted 120 times",
				short: "The voorman was woken 60 times and acted 120 times.",
				detail:
					"data layer noted as ready\nrun of merged #540 stopped\nmerge #546\ntest queue refreshed\n4 build workers\n#548 ci red on 1 unsteady test, time limit of 60 s proven\n6 red ci runs (#501 #505 #509 #512 #531 #534) = time limit under load",
				link: null,
			},
			{
				text: "Not read: Office Mac (no answer within 15 s)",
				short: "The Office Mac gave no answer in time and is not counted.",
				detail: null,
				link: null,
			},
		],
		cleanedUp: [
			{
				text: "8 workspaces cleaned up: their branch was in dev",
				detail:
					"example/whatsapp-forms\nexample/repair-red-1112\nexample/cheaper-ci\nexample/finish-workspaces\nexample/night-builds\nexample/voorman-speed\nexample/test-queue\nexample/plan-status",
				link: null,
			},
		],
		checks: [
			run("ci", "failed", 503, {
				minutes: 58,
				cause: "The check could not start: port 5400 was still in use.",
				log: "https://example.com/logs/503",
			}),
			run("ci", "failed", 522, {
				minutes: 32,
				cause: "One test ran into its time limit.",
			}),
			...Array.from({ length: 37 }, (_, index) =>
				run("ci", "unknown", 500 + index),
			),
			...Array.from({ length: 6 }, () => run("e2e", "unknown", null)),
			...Array.from({ length: 5 }, (_, index) =>
				run("typecheck", "passed", 540 + index, { minutes: 3 }),
			),
		],
		checkTotals: {
			ran: 86,
			passed: 5,
			failed: 2,
			cancelled: 0,
			averageMinutes: 47,
		},
		decisions: [
			{
				id: "d-1",
				text: "rerun --failed of PR job #509 (48926628894) and #512 (48972998838): red only on time limits from runs with 5 s under load",
				short:
					"Two failed checks started again (#509 and #512). They were red on a time limit only, not on the code.",
				issue: null,
				undo: "The reruns are cancelled.",
			},
			{
				id: "d-2",
				text: "server: e2e run of the dev round on old commit 0a1b2c3d (17 h old) stopped: it ran next to the build, load 74, server out of reach for sessions",
				short:
					"The nightly test on an old commit is stopped. It ran for 17 hours and kept the server busy.",
				issue: null,
				undo: null,
			},
			{
				id: "d-3",
				text: "I archived two workspaces that were merged. Their branches stay.",
				issue: null,
				undo: null,
			},
		],
	},
};

/** A red result on the PR's head, as the check queue reports it. */
export const UNIT_TEST_FAILURE: ReportPullRequest["pr"]["failures"][number] = {
	source: "queue",
	task: "test:unit",
	name: "test:unit",
	firstError: "2 tests failed in notes.test.ts",
	cause: null,
	commit: null,
	at: null,
	logId: null,
	url: null,
};

function pullRequest(
	number: number,
	title: string,
	overrides: Partial<ReportPullRequest["pr"]>,
): ReportPullRequest["pr"] {
	return {
		number,
		repo: "example/app",
		url: `https://github.com/example/app/pull/${number}`,
		title,
		head: `${number}`.padStart(7, "a"),
		phases: [2],
		confirmed: true,
		stage: "open",
		checks: "missing",
		failures: [],
		lastSeen: null,
		history: [],
		...overrides,
	};
}

export const REPORT_PULL_REQUESTS: ReportPullRequest[] = [
	{
		pr: pullRequest(503, "Notes on a document", {
			checks: "failed",
			failures: [UNIT_TEST_FAILURE],
		}),
		planTitle: "Notes archive",
		canMerge: false,
		onRepair: () => {},
	},
	{
		pr: pullRequest(505, "Import and export", { checks: "running" }),
		planTitle: "Invoice export",
		canMerge: false,
	},
	{
		pr: pullRequest(522, "Mail upload", { phases: [4, 8] }),
		planTitle: "Calendar sync",
		canMerge: false,
	},
	{
		pr: pullRequest(531, "Field preset", { checks: "passed" }),
		planTitle: "Search filters",
		canMerge: true,
	},
	{
		pr: pullRequest(495, "Already in dev", { stage: "merged" }),
		planTitle: "Search filters",
		canMerge: false,
	},
];

/** Three red PRs: too many for a line each. */
export const MANY_RED_PULL_REQUESTS: ReportPullRequest[] = [503, 509, 512].map(
	(number) => ({
		pr: pullRequest(number, `Change ${number}`, {
			checks: "failed",
			failures: [UNIT_TEST_FAILURE],
		}),
		planTitle: "Notes archive",
		canMerge: false,
	}),
);
