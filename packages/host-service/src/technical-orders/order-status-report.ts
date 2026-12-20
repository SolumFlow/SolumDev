import { createHash } from "node:crypto";
import { z } from "zod";

export const ORDER_STATES = [
	"diagnosis",
	"running",
	"staging",
	"blocked",
	"ready_for_review",
] as const;
export type OrderState = (typeof ORDER_STATES)[number];

export const BLOCK_CAUSES = [
	"checks-failed",
	"outside-allowed-paths",
	"needs-a-choice",
	"time-limit",
	"other",
] as const;
export type BlockCause = (typeof BLOCK_CAUSES)[number];

/** Only numbers and a commit: no field can carry a log, an address or a secret. */
export const evidenceSchema = z.object({
	commit: z
		.string()
		.regex(/^[0-9a-f]{7,64}$/)
		.nullable()
		.catch(null),
	pullRequest: z.number().int().min(1).nullable().catch(null),
	testsPassed: z.number().int().min(0).nullable().catch(null),
	testsFailed: z.number().int().min(0).nullable().catch(null),
});
export type OrderEvidence = z.infer<typeof evidenceSchema>;

export const reportCauseSchema = z
	.enum([...BLOCK_CAUSES, "not-allowed-now", "newer-version"])
	.nullable();

export const reportSchema = z.object({
	/** The same for every attempt, so that the receiver handles it once. */
	reportId: z.string(),
	ticketId: z.string(),
	taskId: z.string(),
	orderId: z.string(),
	orderVersion: z.number(),
	state: z.enum(ORDER_STATES),
	cause: reportCauseSchema,
	evidence: evidenceSchema,
	at: z.number(),
});
export type OrderReport = z.infer<typeof reportSchema>;

const SUMMARY: Record<OrderState, string> = {
	diagnosis: "The cause is being looked into.",
	running: "The work is being done.",
	staging: "The change is on staging.",
	blocked: "The work is blocked.",
	ready_for_review: "The work is ready for review.",
};

const CAUSE: Record<NonNullable<OrderReport["cause"]>, string> = {
	"checks-failed": "The checks fail.",
	"outside-allowed-paths": "It needs files outside the allowed paths.",
	"needs-a-choice": "It needs a choice from a colleague.",
	"time-limit": "The time limit is reached.",
	other: "The cause is in the log on the host.",
	"not-allowed-now":
		"The repository is not confirmed, handed over or open for this order now.",
	"newer-version": "A newer version of the order was released.",
};

const NEXT_STEP: Record<OrderState, string> = {
	diagnosis: "Nothing to do now.",
	running: "Nothing to do now.",
	staging: "Wait for the checks on staging.",
	blocked: "Look at the order and release it again, or do it by hand.",
	ready_for_review:
		"Review the work, then decide about the answer, the hours and closing.",
};

/** Every word comes from here and none from the executor. It never closes a task or ticket. */
export function wordsOf({ state, cause }: OrderReport): {
	summary: string;
	nextStep: string;
} {
	return {
		summary: cause ? `${SUMMARY[state]} ${CAUSE[cause]}` : SUMMARY[state],
		nextStep:
			cause === "newer-version"
				? "Choose: let this version finish, or start the new one."
				: NEXT_STEP[state],
	};
}

export function reportIdOf(...parts: (string | number)[]): string {
	return `rep_${createHash("sha256").update(parts.join("\u0000")).digest("hex").slice(0, 24)}`;
}
