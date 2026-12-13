import { randomUUID } from "node:crypto";
import {
	mkdir,
	readdir,
	readFile,
	rename,
	stat,
	unlink,
	writeFile,
} from "node:fs/promises";
import { dirname, join } from "node:path";
import { z } from "zod";
import { agentStartSchema } from "../../../terminal-agents/recorded-agent-start";

/** One file per terminal, next to the workspace-wide `session.json`. */
const FILE_PATTERN = /^session-([A-Za-z0-9-]{1,80})\.json$/;
export const TERMINAL_ID_PATTERN = /^[A-Za-z0-9-]{1,80}$/;
export const MAX_PROGRESS_FILE_BYTES = 16 * 1024;

export const PROGRESS_STATES = [
	"working",
	"fixing",
	"waiting-for-check",
	"waiting-for-merge",
	"waiting-for-voorman",
	"waiting-for-you",
	"done",
] as const;

/** What a state waits on or works on, by its own id. */
export const progressRefSchema = z.object({
	kind: z.enum(["pr", "check", "question", "action", "phase"]),
	id: z.string().trim().min(1).max(200),
	repo: z.string().trim().min(1).max(200).nullish(),
});

export const MAX_EARLIER_PHASES = 20;

/** What a phase this agent left behind ended on, such as the PR it opened. */
const earlierPhaseSchema = z.object({
	plan: z.string().max(200).nullable(),
	phase: z.number().int().min(0),
	state: z.enum(PROGRESS_STATES).nullable(),
	ref: progressRefSchema,
	at: z.string().min(1),
});

export const terminalProgressSchema = z.object({
	version: z.literal(1),
	terminalId: z.string().regex(TERMINAL_ID_PATTERN),
	workspaceId: z.string().min(1),
	/** The agent start that wrote it; null when no agent ran in the terminal. */
	agent: agentStartSchema.nullable(),
	plan: z.string().max(200).nullable(),
	phase: z
		.object({
			current: z.number().int().min(0),
			total: z.number().int().min(1).nullish(),
			name: z.string().max(200).nullish(),
		})
		.nullable(),
	state: z.enum(PROGRESS_STATES).nullable(),
	ref: progressRefSchema.nullable(),
	step: z.string().max(500).nullable(),
	needs: z.string().max(300).nullable(),
	role: z.string().max(50).nullable(),
	/** Earlier phases of this agent start that ended on a PR, check, question or action. */
	earlier: z.array(earlierPhaseSchema).max(MAX_EARLIER_PHASES).default([]),
	updatedAt: z.string().min(1),
});

export type TerminalProgress = z.infer<typeof terminalProgressSchema>;
export type ProgressRef = z.infer<typeof progressRefSchema>;

export function progressFilePath(gitDir: string, terminalId: string): string {
	if (!TERMINAL_ID_PATTERN.test(terminalId)) {
		throw new Error(`Not a terminal id: ${terminalId}`);
	}
	return join(gitDir, "paradev", `session-${terminalId}.json`);
}

async function readOne(path: string): Promise<TerminalProgress | null> {
	const info = await stat(path).catch(() => null);
	if (!info?.isFile() || info.size > MAX_PROGRESS_FILE_BYTES) return null;
	try {
		const parsed = terminalProgressSchema.safeParse(
			JSON.parse(await readFile(path, "utf8")),
		);
		return parsed.success ? parsed.data : null;
	} catch {
		return null;
	}
}

export function readTerminalProgress(
	gitDir: string,
	terminalId: string,
): Promise<TerminalProgress | null> {
	return readOne(progressFilePath(gitDir, terminalId));
}

/** Every terminal's progress in the git dir. A file that cannot be read is left out. */
export async function readAllTerminalProgress(
	gitDir: string,
): Promise<TerminalProgress[]> {
	const dir = join(gitDir, "paradev");
	const names = await readdir(dir).catch(() => [] as string[]);
	const found = await Promise.all(
		names
			.filter((name) => FILE_PATTERN.test(name))
			.map((name) => readOne(join(dir, name))),
	);
	return found.filter((item): item is TerminalProgress => item !== null);
}

export async function writeTerminalProgress(
	gitDir: string,
	progress: TerminalProgress,
): Promise<void> {
	const path = progressFilePath(gitDir, progress.terminalId);
	await mkdir(dirname(path), { recursive: true });
	const temp = `${path}.${randomUUID()}.tmp`;
	await writeFile(temp, `${JSON.stringify(progress)}\n`);
	await rename(temp, path);
}

export async function removeTerminalProgress(
	gitDir: string,
	terminalId: string,
): Promise<void> {
	await unlink(progressFilePath(gitDir, terminalId)).catch(() => undefined);
}

export interface ProgressUpdate {
	plan?: string | null;
	phase?: TerminalProgress["phase"];
	state?: TerminalProgress["state"];
	ref?: ProgressRef | null;
	step?: string | null;
	needs?: string | null;
	role?: string | null;
}

/**
 * The plan and phase a terminal reported, if the agent that reported it is
 * the one that runs there now; a record made now keeps them for good.
 */
export async function reportedPlanOf(
	gitDir: string,
	terminalId: string,
	agent: TerminalProgress["agent"],
): Promise<{ plan: string; phase: number | null } | null> {
	if (!agent) return null;
	const progress = await readTerminalProgress(gitDir, terminalId).catch(
		() => null,
	);
	if (!progress?.plan || !sameStart(progress.agent, agent)) return null;
	return { plan: progress.plan, phase: progress.phase?.current ?? null };
}

export function sameStart(
	a: TerminalProgress["agent"],
	b: TerminalProgress["agent"],
): boolean {
	if (!a || !b) return a === b;
	return (
		a.agentId === b.agentId &&
		(a.launchId !== undefined || b.launchId !== undefined
			? a.launchId === b.launchId
			: a.startedAt === b.startedAt)
	);
}

/**
 * The next file content. A report from another agent start, or for another
 * plan, starts over: the earlier phase, state and step belong to that one.
 */
export function mergeProgress(
	previous: TerminalProgress | null,
	update: ProgressUpdate,
	context: {
		terminalId: string;
		workspaceId: string;
		agent: TerminalProgress["agent"];
		now: Date;
	},
): TerminalProgress {
	const continues =
		previous !== null &&
		sameStart(previous.agent, context.agent) &&
		(update.plan === undefined || update.plan === previous.plan);
	const base: TerminalProgress =
		continues && previous
			? previous
			: {
					version: 1,
					terminalId: context.terminalId,
					workspaceId: context.workspaceId,
					agent: context.agent,
					plan: null,
					phase: null,
					state: null,
					ref: null,
					step: null,
					needs: null,
					role:
						previous && sameStart(previous.agent, context.agent)
							? previous.role
							: null,
					earlier:
						previous && sameStart(previous.agent, context.agent)
							? previous.earlier
							: [],
					updatedAt: context.now.toISOString(),
				};
	const phaseChanged =
		update.phase !== undefined && update.phase?.current !== base.phase?.current;
	const leaving =
		(phaseChanged || (previous !== null && !continues)) &&
		previous !== null &&
		sameStart(previous.agent, context.agent) &&
		previous.phase !== null &&
		previous.ref !== null
			? [
					{
						plan: previous.plan,
						phase: previous.phase.current,
						state: previous.state,
						ref: previous.ref,
						at: previous.updatedAt,
					},
				]
			: [];
	return {
		...base,
		earlier: [...leaving, ...base.earlier].slice(0, MAX_EARLIER_PHASES),
		agent: context.agent,
		...(update.plan !== undefined ? { plan: update.plan } : {}),
		...(update.phase !== undefined ? { phase: update.phase } : {}),
		...(phaseChanged ? { ref: null, state: null } : {}),
		...(update.state !== undefined ? { state: update.state } : {}),
		...(update.ref !== undefined ? { ref: update.ref } : {}),
		...(update.step !== undefined ? { step: update.step } : {}),
		...(update.needs !== undefined ? { needs: update.needs } : {}),
		...(update.role !== undefined ? { role: update.role } : {}),
		updatedAt: context.now.toISOString(),
	};
}
