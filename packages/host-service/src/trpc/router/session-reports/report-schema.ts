import { z } from "zod";
import { agentStartSchema } from "../../../terminal-agents/recorded-agent-start";
import { httpsUrl } from "../../../utils/https-url";
import { createdBySchema } from "../session-actions/actions-file";

const MAX_LINES = 50;
const line = (max: number) => z.string().trim().min(1).max(max);
const optionalText = (max: number) =>
	z
		.string()
		.trim()
		.max(max)
		.nullish()
		.transform((value) => value || null);
const optionalLink = httpsUrl.nullish().transform((value) => value ?? null);
/** A field added after the first release: a report without it stays valid, and so does a reader that does not know it. */
const laterText = (max: number) => z.string().trim().max(max).nullish();
const count = z.number().int().min(0).max(100_000);
const isoTime = z.string().trim().min(1).max(40);
const list = <T extends z.ZodTypeAny>(item: T) =>
	z.array(item).max(MAX_LINES).default([]);

export const REPORT_KEY_PATTERN = /^[A-Za-z0-9._-]{1,80}$/;
export const DECISION_ID_PATTERN = /^[A-Za-z0-9._-]{1,80}$/;
export const REPORT_ID_PATTERN = /^[A-Za-z0-9-]{1,80}$/;

const textItem = z.object({
	text: line(500),
	/** The line in a few plain words, shown instead of `text` until the reader asks for more. */
	short: laterText(200),
	detail: optionalText(2000),
	link: optionalLink,
});

const checkItem = z.object({
	name: line(80),
	branch: optionalText(300),
	pr: z
		.number()
		.int()
		.positive()
		.nullish()
		.transform((value) => value ?? null),
	outcome: z.enum(["passed", "failed", "cancelled", "unknown"]),
	minutes: z
		.number()
		.min(0)
		.max(24 * 60)
		.nullish()
		.transform((value) => value ?? null),
	computer: optionalText(80),
	log: optionalLink,
	/** Why it failed, in one plain sentence. */
	cause: laterText(300),
});

/** How many checks ran in the period; `checks` may carry only some of them. */
const checkTotals = z.object({
	ran: count,
	passed: count,
	failed: count,
	cancelled: count.default(0),
	averageMinutes: z
		.number()
		.min(0)
		.max(24 * 60)
		.nullish(),
});

const mergedItem = z.object({
	pr: z.number().int().positive(),
	title: line(300),
	url: optionalLink,
	mergedAt: isoTime.nullish().transform((value) => value ?? null),
	branch: optionalText(300),
});

const planItem = z.object({
	planKey: line(200),
	title: line(200),
	from: optionalText(80),
	to: optionalText(80),
	note: optionalText(500),
});

const decisionItem = z.object({
	id: z.string().regex(DECISION_ID_PATTERN),
	text: line(500),
	/** The choice in one plain sentence; `text` stays the exact record. */
	short: laterText(300),
	issue: optionalText(80),
	undo: optionalText(500),
});

/** What a session sends with `paradev reports publish`. */
export const reportInputSchema = z.object({
	version: z.literal(1).default(1),
	kind: z.enum(["morning"]).default("morning"),
	key: z.string().regex(REPORT_KEY_PATTERN),
	title: line(120),
	period: z
		.object({ from: isoTime, until: isoTime })
		.nullish()
		.transform((value) => value ?? null),
	summary: optionalText(1000),
	sections: z
		.object({
			release: list(textItem),
			cleanedUp: list(textItem),
			night: list(textItem),
			checks: list(checkItem),
			checkTotals: checkTotals.nullish(),
			merged: list(mergedItem),
			plans: list(planItem),
			decisions: list(decisionItem),
		})
		.prefault({}),
});

export const reportReplySchema = z.object({
	text: z.string().trim().max(4000),
	undo: z.array(z.string().regex(DECISION_ID_PATTERN)).max(MAX_LINES),
	at: z.number(),
	delivered: z.boolean(),
});

export const reportSchema = reportInputSchema.extend({
	id: z.string().regex(REPORT_ID_PATTERN),
	projectId: z.string().nullable(),
	workspaceId: z.string().min(1),
	terminalId: z.string().min(1),
	agent: agentStartSchema.nullish(),
	createdBy: createdBySchema,
	createdAt: z.number(),
	updatedAt: z.number(),
	readAt: z.number().nullable(),
	reply: reportReplySchema.nullable(),
});

export type ReportInput = z.input<typeof reportInputSchema>;
export type Report = z.infer<typeof reportSchema>;
export type ReportReply = z.infer<typeof reportReplySchema>;
