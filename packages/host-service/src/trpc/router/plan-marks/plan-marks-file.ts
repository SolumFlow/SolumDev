import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { z } from "zod";
import {
	DEFAULT_LOCK_TIMING,
	type LockTiming,
	withFileLock,
} from "../session-actions/actions-file";

export const PLAN_MARKS_FILE = "paradev/plan-marks.json";
export const MAX_PLAN_MARKS = 200;
const MAX_PLAN_MARKS_FILE_BYTES = 64 * 1024;

export const planMarkSchema = z.object({
	plan: z.string().min(1).max(200),
	mark: z.literal("done"),
	by: z.literal("tim"),
	at: z.number(),
});

const planMarksFileSchema = z.object({ marks: z.array(planMarkSchema) });

export type PlanMark = z.infer<typeof planMarkSchema>;

export function planMarksFilePath(commonGitDir: string): string {
	return join(commonGitDir, PLAN_MARKS_FILE);
}

/** A missing or unreadable file has no marks; a mark is a hint, never a source of truth. */
export async function readPlanMarks(path: string): Promise<PlanMark[]> {
	const info = await stat(path).catch(() => null);
	if (!info?.isFile() || info.size > MAX_PLAN_MARKS_FILE_BYTES) return [];
	try {
		const parsed = planMarksFileSchema.safeParse(
			JSON.parse(await readFile(path, "utf8")),
		);
		return parsed.success ? parsed.data.marks : [];
	} catch {
		return [];
	}
}

/** One mark per plan, newest kept, at most `MAX_PLAN_MARKS`. */
export function boundPlanMarks(marks: PlanMark[]): PlanMark[] {
	const byPlan = new Map<string, PlanMark>();
	for (const mark of marks) {
		const current = byPlan.get(mark.plan);
		if (!current || mark.at >= current.at) byPlan.set(mark.plan, mark);
	}
	return [...byPlan.values()]
		.sort((a, b) => b.at - a.at)
		.slice(0, MAX_PLAN_MARKS);
}

/** Read, change and write the marks of one repository, one writer at a time. */
export function updatePlanMarks(
	path: string,
	change: (marks: PlanMark[]) => PlanMark[],
	lock: LockTiming = DEFAULT_LOCK_TIMING,
): Promise<PlanMark[]> {
	return withFileLock(
		path,
		async () => {
			const marks = boundPlanMarks(change(await readPlanMarks(path)));
			await mkdir(dirname(path), { recursive: true });
			const temporary = `${path}.${randomUUID()}.tmp`;
			await writeFile(temporary, `${JSON.stringify({ marks }, null, "\t")}\n`);
			await rename(temporary, path);
			return marks;
		},
		lock,
	);
}
