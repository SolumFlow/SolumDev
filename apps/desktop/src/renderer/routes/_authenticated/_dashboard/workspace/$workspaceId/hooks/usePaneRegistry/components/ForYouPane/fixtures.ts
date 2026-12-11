import type { ForYouAction } from "renderer/routes/_authenticated/_dashboard/hooks/useForYouActions";
import type { SessionQuestionSet } from "renderer/routes/_authenticated/_dashboard/hooks/useSessionQuestions";
import type { PlanInput } from "./utils/buildForYouModel";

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
};

export const SEARCH_PLAN: PlanInput = {
	key: "261201-search-index",
	title: "Faster search",
	description: null,
	status: "pending",
	created: "2026-12-01",
	updated: "2026-12-02",
	phases: phases(["pending", "pending", "pending"]),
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
