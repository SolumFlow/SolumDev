import { spawn } from "node:child_process";

const EXIT_GRACE_MS = 300;

export interface QueueCommandResult {
	exitCode: number;
	stdout: string;
	stderr: string;
	timedOut: boolean;
	tooLarge: boolean;
}

export interface QueueCommandOptions {
	cwd: string;
	env: Record<string, string>;
	timeoutMs: number;
	maxBytes: number;
}

function killGroup(pid: number | undefined): void {
	if (!pid) return;
	try {
		process.kill(-pid, "SIGKILL");
	} catch {
		// The group is already gone.
	}
}

/**
 * Runs one of the project's queue commands without a shell. The child leads
 * its own process group, so a time-out also stops the ssh it started.
 */
export function runQueueCommand(
	argv: readonly string[],
	options: QueueCommandOptions,
): Promise<QueueCommandResult> {
	const [program, ...args] = argv;
	if (!program) throw new Error("A queue command needs a program");
	return new Promise((resolve) => {
		const child = spawn(program, args, {
			cwd: options.cwd,
			env: options.env,
			detached: true,
			stdio: ["ignore", "pipe", "pipe"],
		});
		const out: Buffer[] = [];
		const err: Buffer[] = [];
		let outBytes = 0;
		let errBytes = 0;
		let timedOut = false;
		let tooLarge = false;
		let settled = false;
		// A normal exit leaves the group alone: a shared ssh connection the
		// command left behind for the next read must live on.
		const finish = (exitCode: number, stop = false) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			if (stop) killGroup(child.pid);
			resolve({
				exitCode,
				stdout: Buffer.concat(out).toString("utf8"),
				stderr: Buffer.concat(err).toString("utf8").trim().slice(0, 500),
				timedOut,
				tooLarge,
			});
		};
		const timer = setTimeout(() => {
			timedOut = true;
			finish(124, true);
		}, options.timeoutMs);
		child.stdout.on("data", (chunk: Buffer) => {
			outBytes += chunk.length;
			if (outBytes > options.maxBytes) {
				tooLarge = true;
				finish(1, true);
				return;
			}
			out.push(chunk);
		});
		child.stderr.on("data", (chunk: Buffer) => {
			if (errBytes < 4096) err.push(chunk);
			errBytes += chunk.length;
		});
		child.on("error", (error) => {
			err.push(Buffer.from(error.message));
			finish(127);
		});
		child.on("close", (code) => finish(code ?? 1));
		// A grandchild that keeps the pipe open (a shared ssh connection) would
		// hold "close" back; the output is complete once the command itself exits.
		child.on("exit", (code) => {
			setTimeout(() => finish(code ?? 1), EXIT_GRACE_MS).unref();
		});
	});
}
