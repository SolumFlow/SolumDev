import { z } from "zod";

export const SNAPSHOT_VERSION = 1;
const MAX_ID = 200;
const MAX_TEXT = 500;
const MAX_PATH = 400;
const MAX_PLANS = 1000;
const MAX_PULL_REQUESTS = 500;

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
/** Null: the project does not know it. */
const status = z.string().trim().min(1).max(MAX_ID).nullable();

const isProjectPath = (path: string) =>
	path.length >= 1 &&
	path.length <= MAX_PATH &&
	!path.startsWith("/") &&
	!/^[A-Za-z]:[\\/]/.test(path) &&
	!path.split(/[\\/]/).includes("..") &&
	!path.includes("\0");

export const relativePathSchema = z
	.string()
	.min(1)
	.max(MAX_PATH)
	.refine(isProjectPath, {
		message: "Path must be relative and stay inside the project",
	});

/** A list that names anything but a path inside the project is unknown as a whole. */
const phaseFilesSchema = z
	.array(z.string().max(MAX_PATH * 4))
	.max(500)
	.nullish()
	.transform((files) =>
		files == null || files.every(isProjectPath) ? files : null,
	);

/** What the planner keeps per source. */
export const SOURCE_STATES = ["ok", "failed", "unknown", "stale"] as const;
/** A project may say error for failed and missing for unknown. */
export const REPORTED_SOURCE_STATES = [
	...SOURCE_STATES,
	"error",
	"missing",
] as const;

const sourceSchema = z.union([
	z.enum(REPORTED_SOURCE_STATES),
	z.object({
		status: z.enum(REPORTED_SOURCE_STATES),
		measuredAt: isoTime.nullable(),
	}),
]);

export const PROVENANCE = ["manual", "auto", "unknown"] as const;

/**
 * What happens on a phase right now, as the project sees it. `session`: a session works on
 * the plan of this phase. `branch`: work stands on a branch and no session works on it.
 */
export const PHASE_WORK = [
	"none",
	"build",
	"review",
	"repair",
	"parked",
	"session",
	"branch",
] as const;

/** Which work a capacity band allows: a repair of a red check, small work, finishing a plan, or the rest. */
export const WORK_CATEGORIES = ["normal", "small", "finish", "repair"] as const;

const phaseSchema = z.object({
	id,
	number: z.number().int().min(0).nullish(),
	path: relativePathSchema.nullish(),
	status,
	/** What the phase's own file says; it decides only when `status` is null. */
	fileStatus: z.string().trim().min(1).max(MAX_ID).nullish(),
	dependsOn: z.array(dependency).max(100).nullable(),
	files: phaseFilesSchema,
	pr: z.number().int().min(1).nullable(),
	work: z.enum(PHASE_WORK).nullable(),
	category: z.enum(WORK_CATEGORIES).nullish(),
	branch: z.string().trim().min(1).max(MAX_ID).nullish(),
	workspace: z.string().trim().min(1).max(MAX_ID).nullish(),
	sessionId: z.string().trim().min(1).max(MAX_ID).nullish(),
	provenance: z.enum(PROVENANCE).nullish(),
	approved: z.boolean().nullish(),
});

export const planSchema = z.object({
	id,
	title: z.string().trim().min(1).max(MAX_TEXT).nullish(),
	path: relativePathSchema.nullish(),
	status,
	approved: z.boolean().nullish(),
	/** The workspaces with a session on this plan; null when the project could not list them. */
	workspaces: z
		.array(z.object({ id: z.string().trim().min(1).max(MAX_ID) }))
		.max(50)
		.nullish(),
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

/** A pull request whose checks the project already read into one state. */
export const pullRequestSchema = z.object({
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

/**
 * A pull request as the code host lists it. Its checks are raw, so the planner knows no state
 * of them and does not watch it.
 */
export const listedPullRequestSchema = z.object({
	number: z.number().int().min(1),
	headSha: sha.nullable(),
	checks: z
		.array(
			z.object({
				name: z.string().max(MAX_TEXT),
				state: z.string().max(MAX_ID),
			}),
		)
		.max(500),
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
	plans: z.array(planSchema).max(MAX_PLANS),
	sessions: z.array(sessionSchema).max(200).optional(),
	pullRequests: z
		.array(z.union([pullRequestSchema, listedPullRequestSchema]))
		.max(MAX_PULL_REQUESTS)
		.optional(),
	legacy: legacySchema.nullable(),
});

/** The same snapshot with each plan and pull request still unread, so one bad item costs only itself. */
export const planningSnapshotEnvelopeSchema = planningSnapshotSchema.extend({
	plans: z.array(z.unknown()).max(MAX_PLANS),
	pullRequests: z.array(z.unknown()).max(MAX_PULL_REQUESTS).optional(),
});

export type PlanningSnapshotInput = z.infer<typeof planningSnapshotSchema>;
export type SnapshotPlan = z.infer<typeof planSchema>;
export type SnapshotPhase = z.infer<typeof phaseSchema>;
export type SnapshotSession = z.infer<typeof sessionSchema>;
export type SnapshotPullRequest = z.infer<typeof pullRequestSchema>;
export type SourceState = (typeof SOURCE_STATES)[number];
export type ReportedSourceState = (typeof REPORTED_SOURCE_STATES)[number];
export type PullRequestCheckState = (typeof PULL_REQUEST_CHECK_STATES)[number];
export type WorkCategory = (typeof WORK_CATEGORIES)[number];
export type Provenance = (typeof PROVENANCE)[number];

export function planningSnapshotJsonSchema(): Record<string, unknown> {
	return z.toJSONSchema(planningSnapshotSchema, {
		target: "draft-2020-12",
		io: "input",
	}) as Record<string, unknown>;
}
