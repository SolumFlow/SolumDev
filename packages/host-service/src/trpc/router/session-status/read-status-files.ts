import { readFile, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { z } from "zod";

export const SESSION_STATUS_FILE = "paradev/session.json";
export const CHECKS_STATUS_FILE = "paradev/checks.json";
export const MAX_STATUS_FILE_BYTES = 16 * 1024;

export const sessionStatusSchema = z.object({
	plan: z.string().max(200).nullish(),
	phase: z
		.object({
			current: z.number().int().min(0),
			total: z.number().int().min(1),
			name: z.string().max(200).nullish(),
		})
		.nullish(),
	step: z.string().max(500).nullish(),
	needs: z.string().max(300).nullish(),
	role: z.string().max(50).nullish(),
	updatedAt: z.string().min(1),
});

export const checkStatusSchema = z.object({
	name: z.string().min(1).max(100),
	state: z.enum(["queued", "running", "passed", "failed"]),
	position: z
		.number()
		.int()
		.min(0)
		.nullish()
		.transform((position) => position ?? undefined),
	since: z.string().nullish(),
	detail: z.string().max(500).nullish(),
});

export const checksStatusSchema = z.object({
	checks: z.array(checkStatusSchema).max(50),
	updatedAt: z.string().min(1),
});

export type SessionStatus = z.infer<typeof sessionStatusSchema>;
export type ChecksStatus = z.infer<typeof checksStatusSchema>;

export type StatusFileRead<T> =
	| { unreadable: false; value: T }
	| { unreadable: true };

/**
 * The git dir of a worktree, found without spawning git: `.git` is either the
 * directory itself or a file that points at it (`gitdir: <path>`).
 */
export async function resolveGitDir(
	worktreeRoot: string,
): Promise<string | null> {
	const dotGit = join(worktreeRoot, ".git");
	const info = await stat(dotGit).catch(() => null);
	if (!info) return null;
	if (info.isDirectory()) return dotGit;
	if (!info.isFile()) return null;
	const content = await readFile(dotGit, "utf8").catch(() => "");
	const match = /^gitdir:\s*(.+?)\s*$/m.exec(content);
	return match?.[1] ? resolve(worktreeRoot, match[1]) : null;
}

async function readStatusFile<T>(
	path: string,
	schema: z.ZodType<T>,
): Promise<StatusFileRead<T> | undefined> {
	const info = await stat(path).catch(() => null);
	if (!info) return undefined;
	if (!info.isFile() || info.size > MAX_STATUS_FILE_BYTES) {
		return { unreadable: true };
	}
	try {
		const parsed = schema.safeParse(JSON.parse(await readFile(path, "utf8")));
		return parsed.success
			? { unreadable: false, value: parsed.data }
			: { unreadable: true };
	} catch {
		return { unreadable: true };
	}
}

export async function readStatusFiles(gitDir: string): Promise<{
	session?: StatusFileRead<SessionStatus>;
	checks?: StatusFileRead<ChecksStatus>;
}> {
	const [session, checks] = await Promise.all([
		readStatusFile(join(gitDir, SESSION_STATUS_FILE), sessionStatusSchema),
		readStatusFile(join(gitDir, CHECKS_STATUS_FILE), checksStatusSchema),
	]);
	return { session, checks };
}
