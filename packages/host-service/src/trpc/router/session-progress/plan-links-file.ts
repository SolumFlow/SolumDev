import { randomUUID } from "node:crypto";
import { readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import {
	DEFAULT_LOCK_TIMING,
	withFileLock,
} from "../session-actions/actions-file";

/** In the git dir every worktree shares, so a link outlives its terminal and workspace. */
export const PLAN_LINKS_FILE = "paradev/plan-links.json";
const MAX_LINKS = 500;
const MAX_FILE_BYTES = 512 * 1024;

const linkSchema = z.object({
	/** As the session named it: a plan folder or a title. */
	plan: z.string().trim().min(1).max(200),
	phases: z.array(z.number().int().min(0)).min(1).max(50),
	repo: z.string().trim().min(1).max(200).nullable(),
	number: z.number().int().min(1),
	at: z.string().min(1),
});

const fileSchema = z.object({
	version: z.literal(1),
	links: z.array(linkSchema).max(MAX_LINKS),
});

export type PlanPullRequestLink = z.infer<typeof linkSchema>;

export function planLinksPath(commonGitDir: string): string {
	return join(commonGitDir, PLAN_LINKS_FILE);
}

/** The links, or null when the file exists but cannot be read. */
async function readLinksFile(
	path: string,
): Promise<PlanPullRequestLink[] | null> {
	const info = await stat(path).catch(() => null);
	if (!info) return [];
	if (!info.isFile() || info.size > MAX_FILE_BYTES) return null;
	try {
		const parsed = fileSchema.safeParse(
			JSON.parse(await readFile(path, "utf8")),
		);
		return parsed.success ? parsed.data.links : null;
	} catch {
		return null;
	}
}

export async function readPlanLinks(
	path: string,
): Promise<PlanPullRequestLink[]> {
	return (await readLinksFile(path)) ?? [];
}

const samePullRequest = (
	a: Pick<PlanPullRequestLink, "plan" | "repo" | "number">,
	b: Pick<PlanPullRequestLink, "plan" | "repo" | "number">,
) =>
	a.number === b.number &&
	(a.repo ?? "").toLowerCase() === (b.repo ?? "").toLowerCase() &&
	a.plan.trim().toLowerCase() === b.plan.trim().toLowerCase();

/**
 * Records that a PR belongs to these phases of a plan. A known link gains the
 * phases; the oldest links go first past the limit.
 */
export async function recordPlanLink(
	path: string,
	link: Omit<PlanPullRequestLink, "at">,
	now: Date = new Date(),
): Promise<void> {
	await withFileLock(
		path,
		async () => {
			let links = await readLinksFile(path);
			if (links === null) {
				await rename(path, `${path}.broken`);
				links = [];
			}
			const found = links.find((item) => samePullRequest(item, link));
			const next = found
				? links.map((item) =>
						item === found
							? {
									...item,
									phases: [...new Set([...item.phases, ...link.phases])].sort(
										(a, b) => a - b,
									),
									at: now.toISOString(),
								}
							: item,
					)
				: [...links, { ...link, at: now.toISOString() }];
			const kept = [...next]
				.sort((a, b) => a.at.localeCompare(b.at))
				.slice(-MAX_LINKS);
			const temp = `${path}.${randomUUID()}.tmp`;
			try {
				await writeFile(
					temp,
					`${JSON.stringify({ version: 1, links: kept })}\n`,
				);
				await rename(temp, path);
			} catch (error) {
				await rm(temp, { force: true });
				throw error;
			}
		},
		DEFAULT_LOCK_TIMING,
	);
}
