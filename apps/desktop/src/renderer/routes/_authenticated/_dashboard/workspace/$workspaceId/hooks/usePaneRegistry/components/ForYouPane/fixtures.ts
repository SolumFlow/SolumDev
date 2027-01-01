import type { ForYouAction } from "renderer/routes/_authenticated/_dashboard/hooks/useForYouActions";
import type { SessionQuestionSet } from "renderer/routes/_authenticated/_dashboard/hooks/useSessionQuestions";
import type { SessionActions } from "../SessionsPane/hooks/useSessionActions";
import type { SessionRow } from "../SessionsPane/utils/deriveSessionRows";
import type { PlanCommands } from "./hooks/usePlanCommands";
import type { PlanInput } from "./utils/buildForYouModel";
import { startLoad } from "./utils/startLoad";

export const NOW = Date.parse("2026-12-11T15:00:00Z");
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

function phases(
	statuses: string[],
	titles: string[] = [],
): PlanInput["phases"] {
	return statuses.map((status, index) => ({
		n: index + 1,
		title: titles[index] ?? `Phase ${index + 1}`,
		status,
	}));
}

export const INVOICE_PLAN: PlanInput = {
	key: "261209-invoice-reminders",
	title: "Invoice reminders by email",
	description:
		"Send a polite reminder three days after an invoice is due, and stop when it is paid.",
	status: "in-progress",
	created: "2026-12-09",
	updated: "2026-12-10",
	phases: [
		...phases(
			["completed", "completed", "completed"],
			["Reminder rules", "Email template", "Schedule"],
		),
		{
			n: 4,
			title: "Mail provider",
			status: "in-progress",
			session: { workspaceId: "ws-invoices", name: "invoice-reminders" },
		},
		{ n: 5, title: "Settings page", status: "pending" },
		{ n: 6, title: "Wrap-up", status: "pending" },
	],
	sessions: [{ workspaceId: "ws-invoices", name: "invoice-reminders" }],
	location: {
		where: "branch",
		branch: "ascensie/invoice-reminders",
		checkedAt: NOW,
	},
};

export const CALENDAR_PLAN: PlanInput = {
	key: "261205-calendar-sync",
	title: "Two-way calendar sync",
	description: null,
	status: "in-progress",
	created: "2026-12-05",
	updated: "2026-12-11",
	phases: [
		...phases(
			["completed", "completed", "completed", "completed", "completed"],
			["Read events", "Write events", "Conflicts", "Time zones", "Recurring"],
		),
		{
			n: 6,
			title: "Shared calendars",
			status: "in-progress",
			session: { workspaceId: "ws-calendar", name: "calendar-sync" },
		},
		{ n: 7, title: "Wrap-up", status: "pending" },
	],
	sessions: [{ workspaceId: "ws-calendar", name: "calendar-sync" }],
	location: { where: "dev", branch: "ascensie/calendar-sync", checkedAt: NOW },
};

export const SEARCH_PLAN: PlanInput = {
	key: "261201-search-index",
	title: "Faster search",
	description: null,
	status: "pending",
	created: "2026-12-01",
	updated: "2026-12-02",
	phases: phases(
		["pending", "pending", "pending"],
		["Index schema", "Ranking", "Wrap-up"],
	),
	sessions: [],
};

export const NOTES_PLAN: PlanInput = {
	key: "261130-meeting-notes",
	title: "Meeting notes on contacts",
	description: null,
	status: "in-progress",
	created: "2026-11-30",
	updated: "2026-12-08",
	phases: [],
	sessions: [],
};

function action(
	id: string,
	extra: Partial<ForYouAction> & Pick<ForYouAction, "title">,
): ForYouAction {
	return {
		id,
		projectId: "project-app",
		workspaceId: "ws-invoices",
		terminalId: "terminal-1",
		createdAt: NOW - 2 * DAY,
		createdBy: "agent",
		status: "open",
		ready: true,
		sessionActive: true,
		...extra,
	};
}

export const MAIL_KEY_ACTION = action("action-mail-key", {
	title: "Create an API key at the mail provider",
	why: "Phase 5 sends the reminders through the mail provider and cannot start without a key.",
	steps: [
		"Open the API keys page of the mail provider.",
		"Make a key with permission to send only.",
		"Paste it in the field below.",
	],
	minutes: 5,
	plan: INVOICE_PLAN.key,
	blocksPhases: [5, 6],
	source: { label: "API keys page", url: "https://example.com/api-keys" },
});

export const DNS_ACTION = action("action-dns", {
	title: "Add the SPF record for the sending domain",
	minutes: 10,
	plan: INVOICE_PLAN.key,
	blocksPhases: [6],
	createdAt: NOW - 3 * DAY,
});

export const PUBLISH_ACTION = action("action-publish", {
	title: "Turn on reminders for all teams",
	why: "The switch only exists once the release is live.",
	plan: INVOICE_PLAN.key,
	ready: false,
	waitsFor: "release",
});

export const CALENDAR_ACTION = action("action-calendar", {
	title: "Approve the Google consent screen",
	minutes: 15,
	plan: CALENDAR_PLAN.key,
	workspaceId: "ws-calendar",
	due: "2026-12-20",
	createdAt: NOW - 6 * HOUR,
});

export const DONE_ACTION = action("action-done", {
	title: "Choose the sender name",
	plan: INVOICE_PLAN.key,
	status: "done",
	closedAt: NOW - DAY,
	note: "Billing team",
});

export const CALENDAR_QUESTIONS: SessionQuestionSet = {
	id: "questions-calendar",
	workspaceId: "ws-calendar",
	terminalId: "terminal-2",
	askedAt: NOW - 40 * 60 * 1000,
	askedBy: "agent",
	status: "open",
	sessionActive: true,
	questions: [
		{
			header: "Shared calendars",
			question:
				"Should events from a shared calendar show under the owner or under you?",
			options: [
				{ label: "Under the owner", recommended: true },
				{ label: "Under you" },
			],
		},
	],
};

/** A long text, four answers that each say what they lead to, and why it is asked. */
export const REMINDER_QUESTIONS: SessionQuestionSet = {
	id: "questions-reminders",
	workspaceId: "ws-invoices",
	terminalId: "terminal-1",
	askedAt: NOW - 2 * HOUR,
	askedBy: "agent",
	status: "open",
	sessionActive: true,
	questions: [
		{
			header: "Second reminder",
			question:
				"A customer who has not paid after the first reminder gets a second one. The first goes out seven days after the due date. For the second I can wait another seven days, send it together with a late fee, or stop after one and leave the rest to you. The late fee needs a line in your terms, and I could not find one. Which do you want? I build the schedule and the mail text for it, and the choice also decides what the overview of open invoices shows per customer.",
			why: "The schedule is stored per invoice once it starts, so a later change only works for new invoices.",
			options: [
				{
					label: "After seven more days",
					description:
						"A second mail on day 14, without a fee. Nothing else changes.",
					recommended: true,
				},
				{
					label: "With a late fee",
					description:
						"A second mail on day 14 that adds the fee. I add a line to the terms for you to check.",
				},
				{
					label: "One reminder only",
					description:
						"No second mail. Open invoices stay in your overview until you act.",
				},
				{
					label: "Ask per customer",
					description:
						"Each customer gets a setting. New customers start with one reminder.",
				},
			],
		},
	],
};

export const SEARCH_QUESTIONS: SessionQuestionSet = {
	id: "questions-search",
	workspaceId: "ws-search",
	terminalId: "terminal-3",
	askedAt: NOW - 3 * HOUR,
	askedBy: "agent",
	status: "open",
	sessionActive: true,
	questions: [
		{
			header: "Archived contacts",
			question: "Should search also find contacts that are archived?",
			options: [
				{
					label: "Only on request",
					description: "A switch above the results shows them.",
					recommended: true,
				},
				{ label: "Always", description: "They show greyed out in the list." },
			],
		},
	],
};

function mockUp(
	id: string,
	workspaceId: string,
	minutesAgo: number,
	question: string,
	options: SessionQuestionSet["questions"][number]["options"],
	extra: Partial<SessionQuestionSet> = {},
): SessionQuestionSet {
	return {
		id,
		workspaceId,
		terminalId: `terminal-${workspaceId}`,
		askedAt: NOW - minutesAgo * 60 * 1000,
		askedBy: "agent",
		status: "open",
		sessionActive: true,
		source: "dialog",
		dialog: "waiting",
		questions: [{ header: "Mock-up", question, options }],
		...extra,
	};
}

export const PAYMENT_MOCK_UP = mockUp(
	"mock-up-payment",
	"ws-invoices",
	4,
	"Invoice with a partial payment. The paid part stands above the open amount. Can I build it like this? https://app.example.com/page/partial-payment",
	[
		{
			label: "Build it",
			description: "The session starts with the page.",
			recommended: true,
		},
		{
			label: "Change it",
			description: "The session asks what has to change.",
		},
	],
	{ reported: { plan: INVOICE_PLAN.key, phase: 4 } },
);

export const WEEK_MOCK_UP = mockUp(
	"mock-up-week",
	"ws-calendar",
	180,
	"Week view with shared calendars. Each owner gets one column, and an event of two owners spans both. Variant 1 keeps the hours in a fixed column, variant 2 puts them under the name. Which one do you want? https://app.example.com/page/week-view",
	[
		{ label: "Variant 1: fixed column", recommended: true },
		{ label: "Variant 2: under the name" },
		{ label: "Not yet" },
	],
	{ reported: { plan: CALENDAR_PLAN.key, phase: 6 } },
);

export const SEARCH_MOCK_UP = mockUp(
	"mock-up-search",
	"ws-search",
	60 * 26,
	"Search with a preview beside the results. Keep the preview? https://app.example.com/page/search-preview",
	[{ label: "Keep it" }, { label: "Only the list" }],
);

/** Fifty small actions over the last weeks, as a busy project has them. */
export const MANY_ACTIONS: ForYouAction[] = Array.from(
	{ length: 50 },
	(_, index) =>
		action(`action-many-${index}`, {
			title: [
				"Check the copy of the reminder",
				"Try the calendar on a phone",
				"Approve the terms",
				"Connect the test bank account",
			][index % 4] as string,
			why: "The session cannot do this itself.",
			minutes: [2, 5, 10, 15][index % 4],
			createdAt: NOW - index * 7 * HOUR,
		}),
);

export const MAIL_SECRET_ACTION = action("action-mail-secret", {
	title: "Add the sending key of the mail provider",
	need: "A key with permission to send only.",
	after: "The session sends a test reminder to you.",
	minutes: 5,
	plan: INVOICE_PLAN.key,
	blocksPhases: [5],
	secret: {
		label: "Sending key",
		item: "Mail provider",
		field: "sending key",
	},
});

const QUIET_PLAN_TITLES = [
	"Export contacts to a spreadsheet",
	"Dark mode for the client portal",
	"Bulk edit for products",
	"Two-factor sign-in",
	"Shorter onboarding",
	"Archive old projects",
	"Webhook retries",
	"Faster image uploads",
];

/** Plans with only sessions or nothing running, for a full overview. */
export const QUIET_PLANS: PlanInput[] = QUIET_PLAN_TITLES.map(
	(title, index) => ({
		key: `2611${String(10 + index)}-quiet-${index}`,
		title,
		description: null,
		status: "in-progress",
		created: `2026-11-${String(10 + index)}`,
		updated: `2026-12-0${(index % 9) + 1}`,
		phases: phases(
			Array.from({ length: 3 + (index % 5) }, (_, phase) =>
				phase < 1 + (index % 3) ? "completed" : "pending",
			),
		),
		sessions: [],
	}),
);

/** Many small actions spread over the quiet plans. */
export const QUIET_PLAN_ACTIONS: ForYouAction[] = QUIET_PLANS.slice(
	0,
	5,
).flatMap((plan, index) =>
	Array.from({ length: index === 0 ? 3 : 2 }, (_, step) =>
		action(`action-${plan.key}-${step}`, {
			title: [
				"Check the copy on the confirmation screen",
				"Try it on a phone",
				"Pick the default setting",
			][step] as string,
			plan: plan.key,
			minutes: [5, 20, 2][step],
			createdAt: NOW - (index + step + 1) * DAY,
		}),
	),
);

/** A finished plan whose workspace is in dev but still there. */
export const FINISHED_PLAN: PlanInput = {
	key: "261128-price-lists",
	title: "Price lists per customer",
	description: null,
	status: "in-progress",
	created: "2026-11-28",
	updated: "2026-12-06",
	phases: phases(
		["completed", "completed", "completed"],
		["Model", "Editor", "Wrap-up"],
	),
	sessions: [],
	workspaces: [
		{
			workspaceId: "ws-prices",
			name: "price-lists",
			mergedIntoBase: true,
		},
	],
	location: { where: "main", branch: "ascensie/price-lists", checkedAt: NOW },
};

function sessionRow(
	workspaceId: string,
	name: string,
	extra: Partial<SessionRow>,
): SessionRow {
	return {
		workspaceId,
		name,
		branch: `ascensie/${name}`,
		agentStatus: "idle",
		lastAgentEventAt: NOW - 10 * 60 * 1000,
		agentTerminalId: `terminal-${workspaceId}`,
		terminals: [],
		agentSessions: [],
		waitingOn: { kind: "idle" },
		activity: null,
		checks: [],
		worktree: null,
		ports: [],
		...extra,
	};
}

function activity(
	plan: string | null,
	extra: Partial<Extract<SessionRow["activity"], { unreadable: false }>> = {},
): SessionRow["activity"] {
	return {
		unreadable: false,
		plan,
		phase: null,
		step: null,
		needs: null,
		isVoorman: false,
		updatedAt: new Date(NOW - 5 * 60 * 1000).toISOString(),
		staleForMs: null,
		...extra,
	};
}

const E2E_QUEUED = {
	name: "e2e",
	state: "queued" as const,
	position: 6,
	since: new Date(NOW - 35 * 60 * 1000).toISOString(),
	stale: false,
};

/** The sessions of the project: the voorman, one per running plan, and an idle one. */
export const SESSION_ROWS: SessionRow[] = [
	sessionRow("ws-calendar", "calendar-sync", {
		waitingOn: { kind: "questions", count: 1, failed: false },
		activity: activity(CALENDAR_PLAN.title, {
			phase: { current: 6, total: 7 },
			step: "Shared calendars",
		}),
	}),
	sessionRow("ws-invoices", "invoice-reminders", {
		waitingOn: { kind: "queued", check: E2E_QUEUED },
		activity: activity(INVOICE_PLAN.title, {
			phase: { current: 4, total: 6 },
			step: "Wait for the e2e run of the mail provider",
		}),
		checks: [E2E_QUEUED],
	}),
	sessionRow("ws-voorman", "Voorman", {
		agentStatus: "working",
		waitingOn: { kind: "working" },
		activity: activity(null, { isVoorman: true, step: "Watch the queue" }),
	}),
	sessionRow("ws-prices", "price-lists", {
		activity: null,
	}),
];

export const NOOP_SESSION_ACTIONS: SessionActions = {
	openWorkspace: () => {},
	openTerminal: () => {},
	openChanges: () => {},
	openPlan: () => {},
	sendMessage: async () => true,
	startVoorman: async () => {},
	cleanUp: () => {},
};

export const NOOP_PLAN_COMMANDS: PlanCommands = {
	routeFor: () => ({
		kind: "voorman",
		workspaceId: "ws-voorman",
		name: "Voorman",
		terminalId: "terminal-ws-voorman",
		agent: { agentId: "claude", startedAt: 1 },
	}),
	targetsFor: () => ({
		voorman: {
			workspaceId: "ws-voorman",
			workspaceName: "Voorman",
			terminalId: "terminal-ws-voorman",
			agent: { agentId: "claude", startedAt: 1 },
			confirmed: true,
			phase: null,
			terminalNumber: null,
		},
		recipients: { sessions: [], defaultTerminalId: null },
		busyWorkspaceIds: new Set(),
	}),
	send: async () => true,
	sendText: async () => true,
	markDone: async () => {},
	reopen: async () => {},
	press: async () => true,
	voormanAlive: true,
	startLoad: startLoad(2, {
		freeMemoryPercent: 62,
		loadAverage15m: 6.4,
		cpuCoreCount: 16,
	}),
};
