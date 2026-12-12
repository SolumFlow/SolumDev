import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { projects } from "../../../db/schema";
import { getToolEnvironment } from "../../../terminal/clean-shell-env";
import type { HostServiceContext } from "../../../types";
import { protectedProcedure, queryProcedure, router } from "../../index";
import { resolveCommonGitDir } from "../session-actions/resolve-common-git-dir";
import {
	type CheckQueueConfigRead,
	readCheckQueueConfig,
	readTrustedHash,
	trustFilePath,
	writeTrustedHash,
} from "./check-queue-config";
import { CheckQueueReader } from "./check-queue-reader";
import {
	type CheckQueueConfig,
	type CheckQueueSnapshot,
	ENTRY_ID_PATTERN,
	LOG_ID_PATTERN,
} from "./check-queue-schema";
import {
	createBranchLinker,
	githubLookup,
} from "./find-pull-request-for-branch";
import { runQueueCommand } from "./run-queue-command";

/** A read younger than this is answered from memory: two panes share one read. */
const REUSE_MS = 4_000;
/** How stale a read may be when only the warnings are asked for. */
const WARNINGS_MAX_AGE_MS = 5 * 60_000;
const READ_TIMEOUT_MS = 10_000;
const CHANGE_TIMEOUT_MS = 20_000;
/** The read command plus the pull request lookups of its branches. */
const READ_QUERY_TIMEOUT_MS = 30_000;
const MAX_OUTPUT_BYTES = 256 * 1024;

const projectInput = z.object({ projectId: z.string().min(1) });
const entryId = z.string().regex(ENTRY_ID_PATTERN);

interface ProjectQueue {
	repoPath: string;
	commonGitDir: string | null;
	config: CheckQueueConfigRead;
	trusted: boolean;
}

const readers = new Map<string, { key: string; reader: CheckQueueReader }>();
const linkBranches = createBranchLinker();

async function projectQueue(
	ctx: Pick<HostServiceContext, "db">,
	projectId: string,
): Promise<ProjectQueue> {
	const project = ctx.db
		.select({ repoPath: projects.repoPath })
		.from(projects)
		.where(eq(projects.id, projectId))
		.get();
	if (!project) {
		throw new TRPCError({
			code: "NOT_FOUND",
			message: `Project not found: ${projectId}`,
		});
	}
	const config = await readCheckQueueConfig(project.repoPath);
	const commonGitDir = await resolveCommonGitDir(project.repoPath);
	const trusted =
		config.kind === "ok" && commonGitDir !== null
			? (await readTrustedHash(trustFilePath(commonGitDir))) === config.hash
			: false;
	return { repoPath: project.repoPath, commonGitDir, config, trusted };
}

async function allowedConfig(
	ctx: Pick<HostServiceContext, "db">,
	projectId: string,
): Promise<{ repoPath: string; config: CheckQueueConfig; hash: string }> {
	const queue = await projectQueue(ctx, projectId);
	if (queue.config.kind !== "ok") {
		throw new TRPCError({
			code: "PRECONDITION_FAILED",
			message:
				queue.config.kind === "invalid"
					? queue.config.reason
					: "This project has no check queue",
		});
	}
	if (!queue.trusted) {
		throw new TRPCError({
			code: "FORBIDDEN",
			message: "The project's check queue commands are not allowed yet",
		});
	}
	return {
		repoPath: queue.repoPath,
		config: queue.config.config,
		hash: queue.config.hash,
	};
}

async function run(
	repoPath: string,
	argv: readonly string[],
	timeoutMs: number,
) {
	return runQueueCommand(argv, {
		cwd: repoPath,
		env: await getToolEnvironment(),
		timeoutMs,
		maxBytes: MAX_OUTPUT_BYTES,
	});
}

function readerFor(
	projectId: string,
	repoPath: string,
	config: CheckQueueConfig,
	hash: string,
): CheckQueueReader {
	const key = `${repoPath}\0${hash}`;
	const existing = readers.get(projectId);
	if (existing?.key === key) return existing.reader;
	const reader = new CheckQueueReader(() =>
		run(repoPath, config.read, READ_TIMEOUT_MS),
	);
	readers.set(projectId, { key, reader });
	return reader;
}

function entriesOf(snapshot: CheckQueueSnapshot | null) {
	return (snapshot?.computers ?? []).flatMap((computer) =>
		computer.lanes.flatMap((lane) => [
			...(lane.running ? [lane.running] : []),
			...lane.waiting,
		]),
	);
}

function branchesOf(snapshot: CheckQueueSnapshot | null): string[] {
	const branches = [
		...entriesOf(snapshot).map((entry) => entry.branch),
		...(snapshot?.computers ?? []).flatMap((computer) =>
			computer.recent.map((item) => item.branch),
		),
	];
	return branches.filter((branch): branch is string => !!branch);
}

/** Refuses an id the last read did not offer for this change. */
function requireOffered(
	snapshot: CheckQueueSnapshot | null,
	id: string,
	what: "movable" | "cancellable",
): void {
	const entry = entriesOf(snapshot).find((candidate) => candidate.id === id);
	if (!entry?.[what]) {
		throw new TRPCError({
			code: "CONFLICT",
			message:
				what === "movable"
					? "This check can no longer be moved"
					: "This check can no longer be cancelled",
		});
	}
}

async function change(
	repoPath: string,
	argv: readonly string[],
): Promise<void> {
	const result = await run(repoPath, argv, CHANGE_TIMEOUT_MS);
	if (result.exitCode !== 0) {
		throw new TRPCError({
			code: "CONFLICT",
			message:
				result.stderr ||
				(result.timedOut
					? "The command took too long"
					: `The command stopped with code ${result.exitCode}`),
		});
	}
}

function shellQuote(arg: string): string {
	return `'${arg.replace(/'/g, `'\\''`)}'`;
}

/** The project's check queue: its computers, what runs and waits on each, and changes to that order. */
export const checkQueueRouter = router({
	status: queryProcedure.input(projectInput).query(async ({ ctx, input }) => {
		const queue = await projectQueue(ctx, input.projectId);
		if (queue.config.kind === "missing") return { state: "none" as const };
		if (queue.config.kind === "invalid") {
			return { state: "invalid" as const, reason: queue.config.reason };
		}
		return {
			state: queue.trusted ? ("allowed" as const) : ("ask" as const),
			hash: queue.config.hash,
			commands: queue.config.config,
			canMove: !!queue.config.config.move,
			canCancel: !!queue.config.config.cancel,
			canShowLog: !!queue.config.config.log,
		};
	}),

	allow: protectedProcedure
		.input(projectInput.extend({ hash: z.string().length(64) }))
		.mutation(async ({ ctx, input }) => {
			const queue = await projectQueue(ctx, input.projectId);
			if (queue.config.kind !== "ok" || queue.config.hash !== input.hash) {
				throw new TRPCError({
					code: "CONFLICT",
					message: "The project's commands changed; look again",
				});
			}
			if (!queue.commonGitDir) {
				throw new TRPCError({
					code: "NOT_FOUND",
					message: `The project has no git directory: ${queue.repoPath}`,
				});
			}
			await writeTrustedHash(
				trustFilePath(queue.commonGitDir),
				queue.config.hash,
			);
			return { ok: true as const };
		}),

	read: queryProcedure
		.meta({ timeoutMs: READ_QUERY_TIMEOUT_MS })
		.input(projectInput)
		.query(async ({ ctx, input }) => {
			const { repoPath, config, hash } = await allowedConfig(
				ctx,
				input.projectId,
			);
			const reading = await readerFor(
				input.projectId,
				repoPath,
				config,
				hash,
			).read(REUSE_MS);
			const links = await linkBranches({
				db: ctx.db,
				projectId: input.projectId,
				branches: branchesOf(reading.snapshot),
				lookup: githubLookup(ctx),
			});
			return { ...reading, links };
		}),

	warnings: queryProcedure
		.meta({ timeoutMs: READ_QUERY_TIMEOUT_MS })
		.input(projectInput)
		.query(async ({ ctx, input }) => {
			const queue = await projectQueue(ctx, input.projectId);
			if (queue.config.kind !== "ok" || !queue.trusted) {
				return { warnings: [], checks: null };
			}
			const reader = readerFor(
				input.projectId,
				queue.repoPath,
				queue.config.config,
				queue.config.hash,
			);
			const { snapshot } = await reader.read(WARNINGS_MAX_AGE_MS);
			return {
				warnings: reader.warnings(),
				checks: snapshot ? entriesOf(snapshot).length : null,
			};
		}),

	move: protectedProcedure
		.input(
			projectInput.extend({
				entryId,
				before: entryId.optional(),
				toFront: z.boolean().optional(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			if (!!input.before === !!input.toFront) {
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: "Give either before or toFront",
				});
			}
			const { repoPath, config, hash } = await allowedConfig(
				ctx,
				input.projectId,
			);
			if (!config.move) {
				throw new TRPCError({
					code: "PRECONDITION_FAILED",
					message: "This project cannot move a check",
				});
			}
			const reader = readerFor(input.projectId, repoPath, config, hash);
			const { snapshot } = await reader.read(REUSE_MS);
			requireOffered(snapshot, input.entryId, "movable");
			if (input.before) requireOffered(snapshot, input.before, "movable");
			await change(repoPath, [
				...config.move,
				"--",
				input.entryId,
				...(input.before ? ["--before", input.before] : ["--to-front"]),
			]);
			await reader.read(0);
			return { ok: true as const };
		}),

	cancel: protectedProcedure
		.input(projectInput.extend({ entryId }))
		.mutation(async ({ ctx, input }) => {
			const { repoPath, config, hash } = await allowedConfig(
				ctx,
				input.projectId,
			);
			if (!config.cancel) {
				throw new TRPCError({
					code: "PRECONDITION_FAILED",
					message: "This project cannot cancel a check",
				});
			}
			const reader = readerFor(input.projectId, repoPath, config, hash);
			const { snapshot } = await reader.read(REUSE_MS);
			requireOffered(snapshot, input.entryId, "cancellable");
			await change(repoPath, [...config.cancel, "--", input.entryId]);
			await reader.read(0);
			return { ok: true as const };
		}),

	/** The shell command that prints one finished check's log, for a terminal tab. */
	logCommand: queryProcedure
		.input(projectInput.extend({ logId: z.string().regex(LOG_ID_PATTERN) }))
		.query(async ({ ctx, input }) => {
			const { repoPath, config } = await allowedConfig(ctx, input.projectId);
			if (!config.log) {
				throw new TRPCError({
					code: "PRECONDITION_FAILED",
					message: "This project cannot show a log",
				});
			}
			return {
				cwd: repoPath,
				command: [...config.log, "--", input.logId].map(shellQuote).join(" "),
			};
		}),
});
