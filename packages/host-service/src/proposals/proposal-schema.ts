import { z } from "zod";
import { httpsUrl } from "../utils/https-url";

/** Safe as one path segment, because accounts name folders on disk. */
export const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/;
export const safeIdSchema = z.string().regex(SAFE_ID);

export const DECISIONS = ["plan", "later", "decline", "discuss"] as const;
export const decisionSchema = z.enum(DECISIONS);
export type Decision = z.infer<typeof decisionSchema>;

export const dateSchema = z.string().date();
const momentSchema = z.string().datetime({ offset: true });
export const text = (max: number) => z.string().trim().min(1).max(max);

const evidenceSchema = z
	.object({
		kind: z.enum(["internal", "research"]),
		label: z.string().trim().max(200).nullish(),
		url: httpsUrl.nullish(),
		visible: z.boolean(),
	})
	.transform((evidence) =>
		evidence.visible
			? {
					kind: evidence.kind,
					visible: true,
					label: evidence.label ?? null,
					url: evidence.url ?? null,
				}
			: { kind: evidence.kind, visible: false, label: null, url: null },
	);

export const questionSchema = z
	.object({
		text: text(500),
		options: z
			.array(z.object({ label: text(200), meaning: text(500).nullish() }))
			.min(2)
			.max(4),
		recommended: z.string().trim().nullish(),
	})
	.refine(
		(question) =>
			!question.recommended ||
			question.options.some((option) => option.label === question.recommended),
		"The recommended answer is not one of the options",
	);

export const proposalSchema = z.object({
	accountId: safeIdSchema,
	proposalId: safeIdSchema,
	revision: z.number().int().min(1),
	/** Who may write decisions, as a counter; a decision names the one it read. */
	generation: z.number().int().min(0),
	taskId: text(200),
	reportId: text(200),
	reportVersion: z.number().int().min(1),
	title: text(200),
	problem: text(2000),
	evidence: z.array(evidenceSchema).max(20),
	recommendation: text(2000),
	effort: text(500),
	question: questionSchema.nullish(),
	decision: decisionSchema.nullish(),
	decidedBy: z.string().trim().max(200).nullish(),
	decidedAt: momentSchema.nullish(),
	decisionCommandId: z.string().max(80).nullish(),
	revisitAt: dateSchema.nullish(),
	revisitWhen: z.string().trim().max(200).nullish(),
	/** What was answered to the question, or said in the discussion. */
	answer: z.string().trim().max(1000).nullish(),
	/** False when this person may read the proposal but not decide on it. */
	canDecide: z.boolean().default(true),
	expectedEffect: text(1000).nullish(),
	whyNow: text(1000).nullish(),
	technicalChoices: z.array(text(500)).max(20).nullish(),
	recognitionKey: z.string().trim().max(200).nullish(),
	changes: text(1000).nullish(),
	previousDecisions: z
		.array(
			z.object({
				revision: z.number().int().min(1),
				decision: decisionSchema,
				decidedBy: z.string().trim().max(200).nullish(),
				decidedAt: momentSchema.nullish(),
				note: z.string().trim().max(300).nullish(),
			}),
		)
		.max(20)
		.nullish(),
	taskUrl: httpsUrl.nullish(),
	reportUrl: httpsUrl.nullish(),
});

export type Proposal = z.infer<typeof proposalSchema>;

/** One invalid proposal does not hide the others; the caller reports how many fell out. */
export function parseProposals(
	raw: readonly unknown[],
	accountId: string,
): { proposals: Proposal[]; dropped: number } {
	const proposals: Proposal[] = [];
	for (const item of raw) {
		const parsed = proposalSchema.safeParse(item);
		if (parsed.success && parsed.data.accountId === accountId) {
			proposals.push(parsed.data);
		}
	}
	return { proposals, dropped: raw.length - proposals.length };
}

export const decisionCommandSchema = z
	.object({
		/** Made at the first click and the same for every attempt. */
		commandId: z.string().uuid(),
		proposalId: safeIdSchema,
		expectedRevision: z.number().int().min(1),
		generation: z.number().int().min(0),
		decision: decisionSchema,
		answer: text(1000).optional(),
		reason: text(300).optional(),
		revisitAt: dateSchema.optional(),
		revisitWhen: text(200).optional(),
	})
	.superRefine((command, issues) => {
		const conditions = [command.revisitAt, command.revisitWhen].filter(Boolean);
		if (conditions.length !== (command.decision === "later" ? 1 : 0)) {
			issues.addIssue({
				code: "custom",
				message: "Only later takes a date or a condition, and exactly one",
			});
		}
		if (command.reason && command.decision !== "decline") {
			issues.addIssue({
				code: "custom",
				message: "Only decline takes a reason",
			});
		}
		if (
			command.answer &&
			command.decision !== "discuss" &&
			command.decision !== "plan"
		) {
			issues.addIssue({
				code: "custom",
				message: "Only discuss and plan take an answer",
			});
		}
	});

export type DecisionCommand = z.infer<typeof decisionCommandSchema>;

/** The same choice from a second click or a second window, whatever its id. */
export function isSameChoice(a: DecisionCommand, b: DecisionCommand): boolean {
	return (
		a.proposalId === b.proposalId &&
		a.expectedRevision === b.expectedRevision &&
		a.generation === b.generation &&
		a.decision === b.decision &&
		a.answer === b.answer &&
		a.reason === b.reason &&
		a.revisitAt === b.revisitAt &&
		a.revisitWhen === b.revisitWhen
	);
}
