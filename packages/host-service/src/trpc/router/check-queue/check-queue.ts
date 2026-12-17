import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { projects } from "../../../db/schema";
import { getToolEnvironment } from "../../../terminal/clean-shell-env";
import type { HostServiceContext } from "../../../types";
import { protectedProcedure, queryProcedure, router } from "../../index";
import { resolveCommonGitDir } from "../session-actions/resolve-common-git-dir";
import { resolveGithubRepo } from "../workspace-creation/shared/project-helpers";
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
	checkRetestsPath,
	openRetestFor,
	type RetestReservation,
	readRetestReservations,
	updateRetestReservations,
} from "./check-retest-reservations";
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

const TASK_PATTERN = /^[A-Za-z0-9._:][A-Za-z0-9._:-]{0,59}$/;
const REQUEST_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{7,99}$/;
const COMMIT_PATTERN = /^[0-9a-f]{7,64}$/;

/** The commits a branch points to now, locally and on origin. */
async function branchHeads(
	repoPath: string,
	branch: string,
): Promise<string[]> {
	const heads: string[] = [];
	for (const ref of [`refs/heads/${branch}`, `refs/remotes/origin/${branch}`]) {
		const result = await run(
			repoPath,
			["git", "rev-parse", "--verify", "--quiet", `${ref}^{commit}`],
			READ_TIMEOUT_MS,
		);
		const head = result.stdout.trim();
		if (result.exitCode === 0 && COMMIT_PATTERN.test(head)) heads.push(head);
	}
	return heads;
}

const startsWith = (full: string | null, part: string) =>
	!!full && (full.startsWith(part) || part.startsWith(full));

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
			canRetest: !!queue.config.config.retest,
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
				repo: await resolveGithubRepo(ctx, input.projectId).catch(() => null),
				lookup: githubLookup(ctx),
			});
			const queue = await projectQueue(ctx, input.projectId);
			const retests = queue.commonGitDir
				? await readRetestReservations(checkRetestsPath(queue.commonGitDir))
				: [];
			return { ...reading, links, retests };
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

	/**
	 * Queues a new attempt of a failed or cancelled check, on the revision it
	 * tested or on the branch's current head. The host checks both against its
	 * own reading; the same revision and task get the open retest back.
	 */
	retest: protectedProcedure
		.input(
			projectInput.extend({
				replaces: z.string().regex(LOG_ID_PATTERN),
				task: z.string().regex(TASK_PATTERN),
				commit: z.string().regex(COMMIT_PATTERN),
				requestId: z.string().regex(REQUEST_ID_PATTERN),
			}),
		)
		.mutation(async ({ ctx, input }): Promise<RetestReservation> => {
			const queue = await projectQueue(ctx, input.projectId);
			const { repoPath, config, hash } = await allowedConfig(
				ctx,
				input.projectId,
			);
			if (!config.retest || !queue.commonGitDir) {
				throw new TRPCError({
					code: "PRECONDITION_FAILED",
					message: "This project cannot start a check again from the app",
				});
			}
			const reader = readerFor(input.projectId, repoPath, config, hash);
			const { snapshot } = await reader.read(REUSE_MS);
			const attempt = (snapshot?.computers ?? [])
				.flatMap((computer) => computer.recent)
				.find((item) => item.logId === input.replaces);
			if (
				!attempt ||
				attempt.task !== input.task ||
				(attempt.outcome !== "failed" && attempt.outcome !== "cancelled")
			) {
				throw new TRPCError({
					code: "CONFLICT",
					message: "This check is no longer a failed check in the queue",
				});
			}
			if (attempt.branch?.startsWith("-")) {
				throw new TRPCError({
					code: "CONFLICT",
					message: "This check names a branch the app does not pass on",
				});
			}
			const known = [attempt.testedCommit, attempt.commit].filter(
				(commit): commit is string => !!commit && COMMIT_PATTERN.test(commit),
			);
			const heads = attempt.branch
				? await branchHeads(repoPath, attempt.branch)
				: [];
			const commit = [...known, ...heads].find((full) =>
				startsWith(full, input.commit),
			);
			if (!commit) {
				throw new TRPCError({
					code: "CONFLICT",
					message:
						"This revision is neither the tested one nor the head of its branch",
				});
			}
			const path = checkRetestsPath(queue.commonGitDir);
			const now = Date.now();
			const reserved = await updateRetestReservations(path, (reservations) => {
				const open = openRetestFor(reservations, { ...input, commit }, now);
				if (open) return { reservations, result: { fresh: false, item: open } };
				const item: RetestReservation = {
					requestId: input.requestId,
					task: input.task,
					commit,
					branch: attempt.branch,
					replaces: input.replaces,
					at: now,
					status: "requested",
					message: null,
				};
				return {
					reservations: [...reservations, item],
					result: { fresh: true, item },
				};
			});
			if (!reserved.fresh) return reserved.item;
			const result = await run(
				repoPath,
				[
					...config.retest,
					`--task=${input.task}`,
					`--commit=${commit}`,
					...(attempt.branch ? [`--branch=${attempt.branch}`] : []),
					`--request=${input.requestId}`,
					`--replaces=${input.replaces}`,
				],
				CHANGE_TIMEOUT_MS,
			);
			const status: RetestReservation["status"] = result.timedOut
				? "unknown"
				: result.exitCode === 0
					? "accepted"
					: "failed";
			const message =
				status === "accepted"
					? null
					: result.stderr.trim().slice(0, 500) ||
						(result.timedOut
							? "The command took too long"
							: `The command stopped with code ${result.exitCode}`);
			const settled = await updateRetestReservations(path, (reservations) => {
				const next = reservations.map((item) =>
					item.requestId === input.requestId
						? { ...item, status, message }
						: item,
				);
				return {
					reservations: next,
					result: next.find((item) => item.requestId === input.requestId) ?? {
						...reserved.item,
						status,
						message,
					},
				};
			});
			await reader.read(0).catch(() => undefined);
			return settled;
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
