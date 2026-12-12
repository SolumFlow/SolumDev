import { afterEach, describe, expect, it } from "bun:test";
import {
	mkdirSync,
	mkdtempSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { getProgressReminderScriptContent } from "./progress-reminder-hook";

const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true });
});

function setup() {
	const root = mkdtempSync(path.join(tmpdir(), "progress-reminder-"));
	roots.push(root);
	const repo = path.join(root, "repo");
	mkdirSync(repo);
	Bun.spawnSync({ cmd: ["git", "init", "-q"], cwd: repo });
	const stateDir = path.join(root, "state");
	const progressFile = path.join(repo, ".git", "paradev", "session-t-1.json");
	const run = (
		input: Record<string, unknown> = {},
		env: Record<string, string> = { SUPERSET_TERMINAL_ID: "t-1" },
	) => {
		const clean = Object.fromEntries(
			Object.entries(process.env).filter(
				([key]) => !/^(SUPERSET|PARADEV)_/.test(key),
			),
		);
		const result = Bun.spawnSync({
			cmd: ["bash", "-c", getProgressReminderScriptContent()],
			cwd: repo,
			env: {
				...clean,
				SUPERSET_PROGRESS_REMINDER_STATE_DIR: stateDir,
				...env,
			},
			stdin: Buffer.from(JSON.stringify({ hook_event_name: "Stop", ...input })),
			stdout: "pipe",
		});
		return result.stdout.toString().trim();
	};
	const writeProgress = (secondsAgo: number) => {
		mkdirSync(path.dirname(progressFile), { recursive: true });
		writeFileSync(progressFile, "{}");
		const at = Date.now() / 1000 - secondsAgo;
		utimesSync(progressFile, at, at);
	};
	const turnBeganAgo = (seconds: number) => {
		const at = Date.now() / 1000 - seconds;
		utimesSync(path.join(stateDir, "t-1"), at, at);
	};
	return { run, writeProgress, turnBeganAgo };
}

describe("progress reminder hook", () => {
	it("asks once when the terminal reported before this turn began", () => {
		const { run, writeProgress, turnBeganAgo } = setup();
		writeProgress(600);
		expect(run()).toBe("");
		turnBeganAgo(60);
		const output = JSON.parse(run()) as { decision: string; reason: string };
		expect(output.decision).toBe("block");
		expect(output.reason).toContain("paradev progress report");
		expect(run({ stop_hook_active: true })).toBe("");
	});

	it("also asks in the turn right after a reminder", () => {
		const { run, writeProgress, turnBeganAgo } = setup();
		writeProgress(600);
		run();
		turnBeganAgo(300);
		expect(run()).not.toBe("");
		writeProgress(120);
		expect(run({ stop_hook_active: true })).toBe("");
		expect(run()).not.toBe("");
	});

	it("stays silent when the terminal reported during this turn", () => {
		const { run, writeProgress, turnBeganAgo } = setup();
		run();
		turnBeganAgo(600);
		writeProgress(60);
		expect(run()).toBe("");
	});

	it("stays silent for a terminal that never reported, and outside Paradev", () => {
		const { run, turnBeganAgo } = setup();
		run();
		turnBeganAgo(600);
		expect(run()).toBe("");
		expect(run({}, {})).toBe("");
	});
});
