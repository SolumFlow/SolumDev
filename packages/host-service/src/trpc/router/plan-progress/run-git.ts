import { spawn } from "node:child_process";
import { resolveCommand } from "@superset/shared/resolve-command";

/** Runs git in `cwd` and returns stdout as bytes; `input` goes to stdin. */
export function runGit(
	cwd: string,
	args: string[],
	input?: string,
): Promise<Buffer> {
	return new Promise((resolvePromise, reject) => {
		const child = spawn(resolveCommand("git"), args, {
			cwd,
			stdio: ["pipe", "pipe", "pipe"],
		});
		const out: Buffer[] = [];
		const err: Buffer[] = [];
		child.stdout.on("data", (chunk: Buffer) => out.push(chunk));
		child.stderr.on("data", (chunk: Buffer) => err.push(chunk));
		child.on("error", reject);
		child.on("close", (code) => {
			if (code === 0) resolvePromise(Buffer.concat(out));
			else
				reject(
					Object.assign(
						new Error(
							`git ${args[0]} failed (${code}): ${Buffer.concat(err).toString("utf8").trim()}`,
						),
						{ exitCode: code },
					),
				);
		});
		child.stdin.end(input ?? "");
	});
}

/** Whether HEAD of `cwd` is already in `ref`; `null` when git cannot tell. */
export async function isHeadInRef(
	cwd: string,
	ref: string,
): Promise<boolean | null> {
	try {
		await runGit(cwd, ["merge-base", "--is-ancestor", "HEAD", ref]);
		return true;
	} catch (error) {
		return (error as { exitCode?: number }).exitCode === 1 ? false : null;
	}
}

/** Whether the branch checked out in `cwd` still points where it was made, so none of its work is anywhere yet. */
export async function isBranchUntouched(cwd: string): Promise<boolean> {
	try {
		const branch = (await runGit(cwd, ["symbolic-ref", "-q", "HEAD"]))
			.toString("utf8")
			.trim();
		const [head, history] = await Promise.all([
			runGit(cwd, ["rev-parse", "HEAD"]),
			runGit(cwd, ["reflog", "show", "--format=%H", branch]),
		]);
		const made = history.toString("utf8").trim().split("\n").at(-1);
		return made !== undefined && made === head.toString("utf8").trim();
	} catch {
		return false;
	}
}
