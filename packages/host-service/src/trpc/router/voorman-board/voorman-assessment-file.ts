import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";

/** Written by the voorman after each round, in the git dir every worktree shares. */
export const VOORMAN_ASSESSMENT_FILE = "paradev/voorman-assessment.json";
const MAX_FILE_BYTES = 512 * 1024;

/** Why the voorman does not start a phase now; each has its own words in the app. */
export const PHASE_HOLD_REASONS = [
	"parent-closed",
	"missing-data",
	"in-progress",
	"not-todo",
	"dependency",
	"shared-file",
	"no-file-list",
	"permission",
	"plan-limit",
	"week-budget",
	"machine-capacity",
	"waiting-for-merge",
	"waiting-for-check",
	"existing-work",
	"other",
] as const;

const text = (max: number) => z.string().trim().max(max);
const isoTime = z.string().min(1).max(40);

const phaseVerdictSchema = z.object({
	phase: z.number().int().min(0),
	verdict: z.enum(["candidate", "held", "running", "done"]),
	reason: z
		.enum(PHASE_HOLD_REASONS)
		.nullish()
		.transform((value) => value ?? null),
	/** One sentence, such as which file or which phase it waits for. */
	detail: text(300)
		.nullish()
		.transform((value) => value ?? null),
	/** Where the voorman read it: a Linear issue, a PR, a file. */
	source: text(300)
		.nullish()
		.transform((value) => value ?? null),
});

const planVerdictSchema = z.object({
	/** Plan folder or title. */
	plan: text(200).min(1),
	/** The phase he may take next; null when none. */
	next: z
		.number()
		.int()
		.min(0)
		.nullish()
		.transform((value) => value ?? null),
	phases: z.array(phaseVerdictSchema).max(100).default([]),
});

/** The voorman merges a PR only when all three hold on its head. */
export const MERGE_CONDITIONS = ["checks", "review", "no-rerun"] as const;

const pullRequestVerdictSchema = z.object({
	number: z.number().int().min(1),
	repo: text(200)
		.nullish()
		.transform((value) => value ?? null),
	head: z.string().trim().min(7).max(64),
	conditions: z
		.array(
			z.object({
				name: z.enum(MERGE_CONDITIONS),
				value: z.enum(["yes", "no", "unknown"]),
				reason: text(300)
					.nullish()
					.transform((value) => value ?? null),
			}),
		)
		.max(10),
	/** A conflict with the base branch, in one sentence. */
	conflict: text(300)
		.nullish()
		.transform((value) => value ?? null),
	measuredAt: isoTime,
});

export type VoormanPullRequestVerdict = z.infer<
	typeof pullRequestVerdictSchema
>;

export const voormanAssessmentSchema = z.object({
	version: z.literal(1),
	roundAt: isoTime,
	nextRoundAt: isoTime.nullish().transform((value) => value ?? null),
	slots: z
		.object({
			free: z.number().int().min(0),
			total: z.number().int().min(0),
			/** Why fewer slots are free than usual, such as the week budget. */
			limitedBy: text(200)
				.nullish()
				.transform((value) => value ?? null),
		})
		.nullish()
		.transform((value) => value ?? null),
	plans: z.array(planVerdictSchema).max(200).default([]),
	/** Every open PR he looked at in this round; absent from an older voorman. */
	pullRequests: z.array(pullRequestVerdictSchema).max(200).default([]),
});

export type VoormanAssessment = z.infer<typeof voormanAssessmentSchema>;
export type VoormanPlanVerdict = z.infer<typeof planVerdictSchema>;

export function voormanAssessmentPath(commonGitDir: string): string {
	return join(commonGitDir, VOORMAN_ASSESSMENT_FILE);
}

/** The last round, or null when there is none or it cannot be read. */
export async function readVoormanAssessment(
	path: string,
): Promise<VoormanAssessment | null> {
	const info = await stat(path).catch(() => null);
	if (!info?.isFile() || info.size > MAX_FILE_BYTES) return null;
	try {
		const parsed = voormanAssessmentSchema.safeParse(
			JSON.parse(await readFile(path, "utf8")),
		);
		return parsed.success ? parsed.data : null;
	} catch {
		return null;
	}
}
