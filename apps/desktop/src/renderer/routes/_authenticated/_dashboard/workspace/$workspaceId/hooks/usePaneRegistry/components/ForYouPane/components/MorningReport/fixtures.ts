import type { SessionReport } from "../../hooks/useSessionReports";
import type {
	ReportPlan,
	ReportPullRequest,
	ReportWaitingItem,
} from "./MorningReport";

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

export const REPORT_WAITING: ReportWaitingItem[] = [
	{
		id: "a-1",
		text: "Add the mail key",
		context: "Invoice export",
		needed: "An API key from the mail provider, pasted in the field.",
		after: "The session gets only an op:// reference and tries it on dev.",
	},
	{
		id: "q-1",
		text: "Which calendar wins when both changed?",
		context: "Calendar sync",
	},
];

const phases = (states: ("done" | "running" | "you" | "later")[]) =>
	states.map((state, index) => ({
		n: index + 1,
		state,
		title: `Phase ${index + 1}`,
	}));

export const REPORT_PLANS: ReportPlan[] = [
	{
		key: "plans/invoice-export",
		title: "Invoice export",
		kind: "done-open",
		phases: phases(["done", "done", "done"]),
	},
	{
		key: "plans/calendar-sync",
		title: "Calendar sync",
		kind: "check",
		phases: phases(["done", "done", "running", "later", "later", "later"]),
	},
	{
		key: "plans/search-filters",
		title: "Search filters",
		kind: "running",
		phases: phases(["done", "you", "later", "later"]),
	},
	{
		key: "plans/notes-archive",
		title: "Notes archive",
		kind: "later",
		phases: phases(["later", "later"]),
	},
];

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
		pr: pullRequest(503, "Notes on a document", { checks: "failed" }),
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
