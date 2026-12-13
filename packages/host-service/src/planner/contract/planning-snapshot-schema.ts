import { z } from "zod";

export const SNAPSHOT_VERSION = 1;
const MAX_ID = 200;
const MAX_TEXT = 500;
const MAX_PATH = 400;

const id = z
	.string()
	.trim()
	.min(1)
	.max(MAX_ID)
	.regex(/^[^/\s][^/]*$/, { message: "An id holds no slash" });
const dependency = z
	.string()
	.trim()
	.min(1)
	.max(MAX_ID * 2 + 1)
	.regex(/^[^/\s][^/]*(\/[^/\s][^/]*)?$/);
const isoTime = z.iso.datetime({ offset: true });

export const relativePathSchema = z
	.string()
	.min(1)
	.max(MAX_PATH)
	.refine(
		(path) =>
			!path.startsWith("/") &&
			!/^[A-Za-z]:[\\/]/.test(path) &&
			!path.split(/[\\/]/).includes("..") &&
			!path.includes("\0"),
		{ message: "Path must be relative and stay inside the project" },
	);

export const SOURCE_STATES = ["ok", "failed", "unknown"] as const;

const sourceSchema = z.union([
	z.enum(SOURCE_STATES),
	z.object({
		status: z.enum(SOURCE_STATES),
		measuredAt: isoTime.nullable(),
	}),
]);

export const PROVENANCE = ["manual", "auto", "unknown"] as const;

/** What happens on a phase right now, as the project sees it. */
export const PHASE_WORK = [
	"none",
	"build",
	"review",
	"repair",
	"parked",
] as const;

/** Which work a capacity band allows: a repair of a red check, small work, finishing a plan, or the rest. */
export const WORK_CATEGORIES = ["normal", "small", "finish", "repair"] as const;

const phaseSchema = z.object({
	id,
	number: z.number().int().min(0).nullish(),
	status: z.string().trim().min(1).max(MAX_ID),
	dependsOn: z.array(dependency).max(100).nullable(),
	files: z.array(relativePathSchema).max(500).nullable().optional(),
	pr: z.number().int().min(1).nullable(),
	work: z.enum(PHASE_WORK).nullable(),
	category: z.enum(WORK_CATEGORIES).nullish(),
	branch: z.string().trim().min(1).max(MAX_ID).nullish(),
	workspace: z.string().trim().min(1).max(MAX_ID).nullish(),
	sessionId: z.string().trim().min(1).max(MAX_ID).nullish(),
	provenance: z.enum(PROVENANCE).nullish(),
	approved: z.boolean().nullish(),
});

const planSchema = z.object({
	id,
	title: z.string().trim().min(1).max(MAX_TEXT).nullish(),
	status: z.string().trim().min(1).max(MAX_ID),
	approved: z.boolean().nullish(),
	phases: z.array(phaseSchema).max(200),
});

export const SESSION_STATES = [
	"working",
	"fixing",
	"waiting-for-check",
	"waiting-for-merge",
	"waiting-for-voorman",
	"waiting-for-you",
	"parked",
	"done",
] as const;

const sessionSchema = z.object({
	planId: id,
	phaseId: id.nullable(),
	state: z.enum(SESSION_STATES).nullable(),
	lastProgressAt: isoTime.nullable(),
	owner: z.enum(PROVENANCE),
	workspace: z.string().trim().min(1).max(MAX_ID).nullish(),
	sessionId: z.string().trim().min(1).max(MAX_ID).nullish(),
	alive: z.boolean().nullish(),
});

export const PULL_REQUEST_CHECK_STATES = [
	"waiting-github",
	"waiting-server-queue",
	"running",
	"failed",
	"passed",
	"cancelled",
] as const;

const sha = z
	.string()
	.trim()
	.regex(/^[0-9a-f]{7,64}$/);

const pullRequestSchema = z.object({
	number: z.number().int().min(1),
	planId: id.nullish(),
	phaseId: id.nullish(),
	headSha: sha.nullable(),
	testedBaseSha: sha.nullable(),
	runId: z.string().trim().min(1).max(MAX_ID).nullable(),
	attempt: z.number().int().min(0).max(1000).nullable(),
	state: z.enum(PULL_REQUEST_CHECK_STATES),
	stateSince: isoTime.nullable(),
	failingStep: z.string().trim().min(1).max(MAX_ID).nullish(),
	errorSignature: z.string().max(MAX_TEXT).nullish(),
	lastProgressAt: isoTime.nullish(),
	processActive: z.boolean().nullish(),
	sharedInfra: z.boolean().nullish(),
	files: z.array(relativePathSchema).max(500).nullish(),
});

const legacySchema = z.object({
	candidate: dependency.nullable(),
	reason: z.string().trim().min(1).max(MAX_ID).nullable(),
});

export const planningSnapshotSchema = z.object({
	version: z.literal(SNAPSHOT_VERSION),
	projectId: id,
	snapshotId: id,
	measuredAt: isoTime,
	baseSha: sha.nullable(),
	sources: z.record(id, sourceSchema),
	plans: z.array(planSchema).max(200),
	sessions: z.array(sessionSchema).max(200).optional(),
	pullRequests: z.array(pullRequestSchema).max(200).optional(),
	legacy: legacySchema.nullable(),
});

export type PlanningSnapshotInput = z.infer<typeof planningSnapshotSchema>;
export type SnapshotPlan = z.infer<typeof planSchema>;
export type SnapshotPhase = z.infer<typeof phaseSchema>;
export type SnapshotSession = z.infer<typeof sessionSchema>;
export type SnapshotPullRequest = z.infer<typeof pullRequestSchema>;
export type SourceState = (typeof SOURCE_STATES)[number];
export type PullRequestCheckState = (typeof PULL_REQUEST_CHECK_STATES)[number];
export type WorkCategory = (typeof WORK_CATEGORIES)[number];
export type Provenance = (typeof PROVENANCE)[number];

export function planningSnapshotJsonSchema(): Record<string, unknown> {
	return z.toJSONSchema(planningSnapshotSchema, {
		target: "draft-2020-12",
		io: "input",
	}) as Record<string, unknown>;
}
