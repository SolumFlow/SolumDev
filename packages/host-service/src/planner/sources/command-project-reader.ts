import { type ChildProcess, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { runGit } from "../../trpc/router/plan-progress/run-git";
import {
	type ParseSnapshotResult,
	parsePlanningSnapshot,
	type SnapshotProblemCode,
} from "../contract/parse-planning-snapshot";
import {
	checkoutOfBranch,
	importsStayInFolder,
	placePinnedFolder,
	readFolderContent,
	readPinnedFolder,
} from "./pinned-producer-folder";
import type { ProjectReader } from "./project-reader";
import { type ProducerCommand, readTrustedProducer } from "./trusted-producers";

export const MAX_PRODUCER_STDOUT = 8 * 1024 * 1024;
export const DEFAULT_PRODUCER_TIMEOUT_MS = 60_000;
/** A producer asks the issue tracker and the code host, so it runs at most this often. */
export const DEFAULT_PRODUCER_INTERVAL_MS = 5 * 60_000;
export const PRODUCER_PATH =
	"/usr/bin:/bin:/usr/sbin:/sbin:/opt/homebrew/bin:/usr/local/bin";

export interface CommandProjectReaderOptions {
	plannerDir: string;
	commands: Record<string, ProducerCommand>;
	/** The main clone of each linked project. */
	repoPathOf: (projectId: string) => string | null | Promise<string | null>;
	/** Wins over the command's own limit. */
	timeoutMs?: number;
	maxAgeMs?: number;
	minIntervalMs?: number;
	executable?: string;
	home?: string;
}

export interface ProducerRun {
	exitCode: number | null;
	stderrBytes: number;
}

interface LastRun {
	at: number;
	failure: SnapshotProblemCode | null;
	/** The last output that was JSON, kept through later failures. */
	good: unknown | null;
}

type Outcome = { raw: unknown } | { code: SnapshotProblemCode; ran: boolean };

const fail = (
	code: SnapshotProblemCode,
	measuredAt: number | null = null,
): ParseSnapshotResult => ({
	ok: false,
	problem: {
		code,
		source: "producer",
		blocks: ["start", "resume", "reserve", "monitor"],
		measuredAt,
	},
});

const untrusted: Outcome = { code: "untrusted-version", ran: false };
const missing: Outcome = { code: "producer-missing", ran: false };

/**
 * Runs the producer of a project only as the folder the owner of the machine trusted: read
 * from the pinned commit, checked, written into the planner's own folder, and that copy runs.
 * It reads the project's checkout through git and never runs a file of the working tree.
 */
export class CommandProjectReader implements ProjectReader {
	lastRun: ProducerRun | null = null;
	private readonly last = new Map<string, LastRun>();
	private readonly running = new Set<ChildProcess>();

	constructor(private readonly options: CommandProjectReaderOptions) {}

	async read(projectId: string, now: number): Promise<ParseSnapshotResult> {
		const interval = this.options.minIntervalMs ?? DEFAULT_PRODUCER_INTERVAL_MS;
		const before = this.last.get(projectId);
		if (before && now - before.at < interval) {
			return this.answer(projectId, before, now);
		}
		const began = performance.now();
		const outcome = await this.produce(projectId);
		if ("code" in outcome && !outcome.ran) return fail(outcome.code);
		// A run takes a while; the answer is read when it ends, on the caller's clock.
		const at = now + Math.ceil(performance.now() - began);
		const run: LastRun =
			"raw" in outcome
				? { at, failure: null, good: outcome.raw }
				: { at, failure: outcome.code, good: before?.good ?? null };
		this.last.set(projectId, run);
		return this.answer(projectId, run, at);
	}

	/** Ends a run that is under way, so the planner can stop without waiting for it. */
	stop(): void {
		for (const child of this.running) child.kill("SIGKILL");
	}

	/** The last good output with its own time of measurement, and what went wrong after it. */
	private answer(
		projectId: string,
		run: LastRun,
		now: number,
	): ParseSnapshotResult {
		if (run.good === null) return fail(run.failure ?? "producer-failed");
		const parsed = parsePlanningSnapshot(run.good, {
			readAt: now,
			maxAgeMs: this.options.maxAgeMs,
		});
		if (parsed.ok && parsed.snapshot.projectId !== projectId) {
			return fail("not-json");
		}
		if (!parsed.ok || run.failure === null) return parsed;
		return {
			ok: true,
			snapshot: {
				...parsed.snapshot,
				problems: [
					...parsed.snapshot.problems,
					{
						code: run.failure,
						source: "producer",
						blocks: ["start", "resume", "reserve"],
						measuredAt: run.at,
					},
				],
			},
		};
	}

	private async produce(projectId: string): Promise<Outcome> {
		const command = this.options.commands[projectId];
		const repoPath = await this.options.repoPathOf(projectId);
		if (!command || !repoPath) return missing;
		const trusted = await readTrustedProducer(
			this.options.plannerDir,
			projectId,
		);
		if (!trusted || trusted.path !== command.path) return untrusted;
		const folder = await readPinnedFolder(
			repoPath,
			trusted.commit,
			command.path,
		);
		if ("refused" in folder) {
			return folder.refused === "not-in-commit" ? missing : untrusted;
		}
		if (folder.tree !== trusted.tree) return untrusted;
		const checkout = command.checkoutBranch
			? await checkoutOfBranch(repoPath, command.checkoutBranch)
			: repoPath;
		if (!checkout) return missing;
		let gitDir: string;
		let content: Map<string, Buffer>;
		try {
			gitDir = (await runGit(checkout, ["rev-parse", "--absolute-git-dir"]))
				.toString("utf8")
				.trim();
			content = await readFolderContent(repoPath, folder);
		} catch {
			return missing;
		}
		if (!importsStayInFolder(content, folder.script)) return untrusted;
		const placed = await placePinnedFolder(
			join(
				this.options.plannerDir,
				"producers",
				createHash("sha256").update(projectId).digest("hex").slice(0, 16),
			),
			folder,
			content,
		);
		try {
			const output = await this.run(placed.script, command, checkout, gitDir);
			if ("code" in output) return { code: output.code, ran: true };
			let raw: unknown;
			try {
				raw = JSON.parse(output.stdout);
			} catch {
				return { code: "not-json", ran: true };
			}
			if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
				return { code: "not-json", ran: true };
			}
			return { raw };
		} finally {
			await rm(placed.root, { recursive: true, force: true });
		}
	}

	private run(
		script: string,
		command: ProducerCommand,
		checkout: string,
		gitDir: string,
	): Promise<{ stdout: string } | { code: SnapshotProblemCode }> {
		const executable = this.options.executable ?? process.execPath;
		// The copy stands outside the repository, so git is told where the project is.
		const env: Record<string, string> = {
			HOME: this.options.home ?? process.env.HOME ?? "/",
			PATH: PRODUCER_PATH,
			GIT_DIR: gitDir,
			GIT_WORK_TREE: checkout,
			...command.env?.(checkout),
		};
		if (process.versions.electron) env.ELECTRON_RUN_AS_NODE = "1";
		return new Promise((resolve) => {
			const child = spawn(executable, [script, ...command.args], {
				cwd: checkout,
				env,
				stdio: ["ignore", "pipe", "pipe"],
			});
			this.running.add(child);
			const chunks: Buffer[] = [];
			let size = 0;
			let stderrBytes = 0;
			let settled = false;
			const finish = (
				result: { stdout: string } | { code: SnapshotProblemCode },
			) => {
				if (settled) return;
				settled = true;
				clearTimeout(timer);
				resolve(result);
			};
			const timer = setTimeout(
				() => {
					child.kill("SIGKILL");
					finish({ code: "timeout" });
				},
				this.options.timeoutMs ??
					command.timeoutMs ??
					DEFAULT_PRODUCER_TIMEOUT_MS,
			);
			child.stdout.on("data", (chunk: Buffer) => {
				size += chunk.length;
				if (size > MAX_PRODUCER_STDOUT) {
					child.kill("SIGKILL");
					finish({ code: "output-too-large" });
					return;
				}
				chunks.push(chunk);
			});
			child.stderr.on("data", (chunk: Buffer) => {
				stderrBytes += chunk.length;
			});
			child.on("error", () => {
				this.running.delete(child);
				finish({ code: "producer-missing" });
			});
			child.on("close", (exitCode) => {
				this.running.delete(child);
				this.lastRun = { exitCode, stderrBytes };
				if (exitCode !== 0) finish({ code: "producer-failed" });
				else finish({ stdout: Buffer.concat(chunks).toString("utf8") });
			});
		});
	}
}
