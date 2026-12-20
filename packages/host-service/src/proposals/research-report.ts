import { z } from "zod";
import { httpsUrl } from "../utils/https-url";
import {
	dateSchema,
	questionSchema,
	safeIdSchema,
	text,
} from "./proposal-schema";

export const MAX_PROPOSALS_PER_ROUND = 3;

const sourceSchema = z
	.object({
		name: text(200),
		read: z.boolean(),
		problem: text(300).nullish(),
		url: httpsUrl.nullish(),
	})
	.refine(
		(source) => source.read || source.problem,
		"A source that was not read needs its problem",
	);

const findingSchema = z
	.object({
		text: text(1000),
		kind: z.enum(["fact", "assumption"]),
		sources: z.array(text(200)).max(10).default([]),
	})
	.refine(
		(finding) => finding.kind === "assumption" || finding.sources.length > 0,
		"A fact needs at least one source",
	);

/** Strict, so that a second question is refused and not silently lost. */
const candidateSchema = z
	.object({
		/** Problem, audience and wanted result; the same idea keeps the same key. */
		recognitionKey: text(200),
		title: text(200),
		problem: text(2000),
		recommendation: text(2000),
		effort: text(500),
		whyNow: text(1000),
		expectedEffect: text(1000).nullish(),
		question: questionSchema.nullish(),
		/** Brings a declined proposal back, which takes evidence that is new. */
		reopens: z
			.object({ proposalId: safeIdSchema, newEvidence: text(1000) })
			.nullish(),
	})
	.strict();

/** Text from outside is only ever stored and shown: no field names something to run. */
export const researchReportSchema = z
	.object({
		title: text(200),
		date: dateSchema,
		period: z.object({ from: dateSchema, to: dateSchema }),
		sources: z.array(sourceSchema).min(1).max(30),
		findings: z.array(findingSchema).max(50),
		outcome: text(4000),
		alternatives: z.array(text(1000)).max(10).default([]),
		trial: text(1000).nullish(),
		proposals: z.array(candidateSchema).max(MAX_PROPOSALS_PER_ROUND),
	})
	.strict();

export type ResearchReport = z.infer<typeof researchReportSchema>;
export type ProposalCandidate = ResearchReport["proposals"][number];
