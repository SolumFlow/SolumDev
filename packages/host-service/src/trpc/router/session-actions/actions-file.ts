import { randomUUID } from "node:crypto";
import {
	mkdir,
	open,
	readFile,
	rename,
	stat,
	unlink,
	writeFile,
} from "node:fs/promises";
import { dirname, join } from "node:path";
import { z } from "zod";
import { agentStartSchema } from "../../../terminal-agents/recorded-agent-start";
import { reportedPlanSchema } from "../session-questions/questions-file";

export const ACTIONS_FILE = "paradev/actions.json";
export const MAX_ACTIONS_FILE_BYTES = 256 * 1024;
export const CLOSED_ACTION_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
export const STALE_LOCK_MS = 30_000;

export const httpsUrl = z
	.string()
	.trim()
	.max(2000)
	.url()
	.refine((url) => url.startsWith("https://"), "Only https links");

/** What a session sends with `paradev actions add`. */
export const actionInputSchema = z.object({
	title: z.string().trim().min(1).max(120),
	why: z.string().trim().max(1000).nullish(),
	/** What the user has to provide, for the report. */
	need: z.string().trim().max(300).nullish(),
	/** What happens after it is done. */
	after: z.string().trim().max(300).nullish(),
	steps: z.array(z.string().trim().min(1).max(300)).max(10).nullish(),
	minutes: z
		.number()
		.int()
		.min(0)
		.max(24 * 60)
		.nullish(),
	plan: z.string().trim().min(1).max(200).nullish(),
	blocksPhases: z.array(z.number().int().min(0).max(999)).max(50).nullish(),
	waitsFor: z.string().trim().min(1).max(200).nullish(),
	due: z.string().trim().min(1).max(40).nullish(),
	source: z
		.object({ label: z.string().trim().min(1).max(80), url: httpsUrl })
		.nullish(),
	run: z
		.object({
			label: z.string().trim().min(1).max(60),
			command: z.string().trim().min(1).max(1000),
		})
		.nullish(),
	secret: z
		.object({
			label: z.string().trim().min(1).max(100),
			item: z.string().trim().min(1).max(200),
			field: z.string().trim().min(1).max(100),
		})
		.nullish(),
});

export const createdBySchema = z.enum(["agent", "voorman"]);

export const actionSchema = actionInputSchema.extend({
	id: z.string().min(1),
	projectId: z.string().nullable(),
	workspaceId: z.string().min(1),
	terminalId: z.string().min(1),
	agent: agentStartSchema.nullish(),
	reported: reportedPlanSchema.nullish(),
	createdAt: z.number(),
	createdBy: createdBySchema,
	status: z.enum(["open", "done", "cancelled"]),
	ready: z.boolean(),
	closedAt: z.number().optional(),
	note: z.string().optional(),
	secretRef: z.string().optional(),
	delivered: z.boolean().optional(),
	runResult: z
		.object({ exitCode: z.number().int(), at: z.number() })
		.optional(),
});

const actionsFileSchema = z.object({ actions: z.array(actionSchema) });

export type ActionInput = z.infer<typeof actionInputSchema>;
export type Action = z.infer<typeof actionSchema>;

export function actionsFilePath(commonGitDir: string): string {
	return join(commonGitDir, ACTIONS_FILE);
}

/** A missing file is empty. A file that cannot be read yields `null`. */
export async function readActions(path: string): Promise<Action[] | null> {
	const info = await stat(path).catch(() => null);
	if (!info) return [];
	if (!info.isFile() || info.size > MAX_ACTIONS_FILE_BYTES) return null;
	try {
		const parsed = actionsFileSchema.safeParse(
			JSON.parse(await readFile(path, "utf8")),
		);
		return parsed.success ? parsed.data.actions : null;
	} catch {
		return null;
	}
}

function withoutExpired(actions: Action[], now: number): Action[] {
	return actions.filter(
		(action) =>
			action.status === "open" ||
			(action.closedAt ?? action.createdAt) > now - CLOSED_ACTION_RETENTION_MS,
	);
}

async function writeActions(path: string, actions: Action[]): Promise<void> {
	await mkdir(dirname(path), { recursive: true });
	const temporary = `${path}.${randomUUID()}.tmp`;
	await writeFile(temporary, `${JSON.stringify({ actions }, null, "\t")}\n`);
	await rename(temporary, path);
}

export interface LockTiming {
	retryMs: number;
	timeoutMs: number;
	staleMs: number;
}

export const DEFAULT_LOCK_TIMING: LockTiming = {
	retryMs: 25,
	timeoutMs: 5_000,
	staleMs: STALE_LOCK_MS,
};

/**
 * One writer across processes: each organization runs its own host service,
 * so two of them can share a project. A lock left behind by a crashed
 * writer counts as free once it is older than `staleMs`.
 */
export async function withFileLock<T>(
	path: string,
	run: () => Promise<T>,
	timing: LockTiming,
): Promise<T> {
	const lockPath = `${path}.lock`;
	await mkdir(dirname(path), { recursive: true });
	const deadline = Date.now() + timing.timeoutMs;
	for (;;) {
		try {
			const handle = await open(lockPath, "wx");
			await handle.close();
			break;
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
			const info = await stat(lockPath).catch(() => null);
			if (info && Date.now() - info.mtimeMs > timing.staleMs) {
				await unlink(lockPath).catch(() => undefined);
				continue;
			}
			if (Date.now() > deadline) {
				throw new Error(`The file is locked: ${lockPath}`);
			}
			await new Promise((done) => setTimeout(done, timing.retryMs));
		}
	}
	try {
		return await run();
	} finally {
		await unlink(lockPath).catch(() => undefined);
	}
}

const updatesInFlight = new Map<string, Promise<unknown>>();

/**
 * Read, change and write the file of one project. Updates to a path run one
 * at a time in this process and under a lock file across processes. A file
 * that cannot be read is kept aside as `.broken`, not overwritten.
 */
export function updateActions<T>(
	path: string,
	change: (actions: Action[]) => Promise<{ actions: Action[]; result: T }>,
	options: { now?: () => number; lock?: LockTiming } = {},
): Promise<T> {
	const now = options.now ?? Date.now;
	const previous = updatesInFlight.get(path) ?? Promise.resolve();
	const task = previous.then(() =>
		withFileLock(
			path,
			async () => {
				let actions = await readActions(path);
				if (actions === null) {
					await rename(path, `${path}.broken`);
					actions = [];
				}
				const changed = await change(actions);
				await writeActions(path, withoutExpired(changed.actions, now()));
				return changed.result;
			},
			options.lock ?? DEFAULT_LOCK_TIMING,
		),
	);
	const settled = task
		.catch(() => undefined)
		.finally(() => {
			if (updatesInFlight.get(path) === settled) updatesInFlight.delete(path);
		});
	updatesInFlight.set(path, settled);
	return task;
}
