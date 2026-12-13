import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { runGit } from "../../trpc/router/plan-progress/run-git";
import {
	type ParseSnapshotResult,
	parsePlanningSnapshot,
	type SnapshotProblemCode,
} from "../contract/parse-planning-snapshot";
import type { ProjectReader } from "./project-reader";
import {
	onlyNodeImports,
	type ProducerCommand,
	readTrustedProducer,
} from "./trusted-producers";

export const MAX_PRODUCER_STDOUT = 1024 * 1024;
export const DEFAULT_PRODUCER_TIMEOUT_MS = 60_000;
export const PRODUCER_PATH =
	"/usr/bin:/bin:/usr/sbin:/sbin:/opt/homebrew/bin:/usr/local/bin";

export interface CommandProjectReaderOptions {
	plannerDir: string;
	commands: Record<string, ProducerCommand>;
	/** The main clone of each linked project; the producer runs there. */
	repoPathOf: (projectId: string) => string | null | Promise<string | null>;
	timeoutMs?: number;
	maxAgeMs?: number;
	executable?: string;
	home?: string;
}

export interface ProducerRun {
	exitCode: number | null;
	stderrBytes: number;
}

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

/**
 * Runs the producer of a project only as the blob Tim trusted: read from the pinned commit,
 * checked, copied into the planner's own folder, and that copy runs.
 */
export class CommandProjectReader implements ProjectReader {
	lastRun: ProducerRun | null = null;

	constructor(private readonly options: CommandProjectReaderOptions) {}

	async read(projectId: string, now: number): Promise<ParseSnapshotResult> {
		const command = this.options.commands[projectId];
		const repoPath = await this.options.repoPathOf(projectId);
		if (!command || !repoPath) return fail("producer-missing");
		const trusted = await readTrustedProducer(
			this.options.plannerDir,
			projectId,
		);
		if (!trusted || trusted.path !== command.path) {
			return fail("untrusted-version");
		}
		let blob: string;
		let source: Buffer;
		try {
			blob = (
				await runGit(repoPath, [
					"rev-parse",
					`${trusted.commit}:${command.path}`,
				])
			)
				.toString("utf8")
				.trim();
			if (blob !== trusted.blob) return fail("untrusted-version");
			source = await runGit(repoPath, ["cat-file", "blob", blob]);
		} catch {
			return fail("producer-missing");
		}
		if (!onlyNodeImports(source.toString("utf8"))) {
			return fail("untrusted-version");
		}
		const copy = await this.placeCopy(projectId, blob, source);
		const output = await this.run(copy, command.args, repoPath);
		if ("code" in output) return fail(output.code);
		let raw: unknown;
		try {
			raw = JSON.parse(output.stdout);
		} catch {
			return fail("not-json");
		}
		if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
			return fail("not-json");
		}
		const parsed = parsePlanningSnapshot(raw, {
			readAt: now,
			maxAgeMs: this.options.maxAgeMs,
		});
		if (parsed.ok && parsed.snapshot.projectId !== projectId) {
			return fail("not-json");
		}
		return parsed;
	}

	private async placeCopy(
		projectId: string,
		blob: string,
		source: Buffer,
	): Promise<string> {
		const dir = join(
			this.options.plannerDir,
			"producers",
			createHash("sha256").update(projectId).digest("hex").slice(0, 16),
		);
		await mkdir(dir, { recursive: true, mode: 0o700 });
		await chmod(dir, 0o700);
		const path = join(dir, `${blob}.mjs`);
		const existing = await readFile(path).catch(() => null);
		if (!existing?.equals(source)) {
			await writeFile(path, source, { mode: 0o600 });
		}
		return path;
	}

	private run(
		script: string,
		args: string[],
		cwd: string,
	): Promise<{ stdout: string } | { code: SnapshotProblemCode }> {
		const executable = this.options.executable ?? process.execPath;
		const env: Record<string, string> = {
			HOME: this.options.home ?? process.env.HOME ?? "/",
			PATH: PRODUCER_PATH,
		};
		if (process.versions.electron) env.ELECTRON_RUN_AS_NODE = "1";
		return new Promise((resolve) => {
			const child = spawn(executable, [script, ...args], {
				cwd,
				env,
				stdio: ["ignore", "pipe", "pipe"],
			});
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
			const timer = setTimeout(() => {
				child.kill("SIGKILL");
				finish({ code: "timeout" });
			}, this.options.timeoutMs ?? DEFAULT_PRODUCER_TIMEOUT_MS);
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
			child.on("error", () => finish({ code: "producer-missing" }));
			child.on("close", (exitCode) => {
				this.lastRun = { exitCode, stderrBytes };
				if (exitCode !== 0) finish({ code: "producer-failed" });
				else finish({ stdout: Buffer.concat(chunks).toString("utf8") });
			});
		});
	}
}
