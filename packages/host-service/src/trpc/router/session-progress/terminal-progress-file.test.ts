import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	mergeProgress,
	readAllTerminalProgress,
	removeTerminalProgress,
	reportedPlanOf,
	type TerminalProgress,
	writeTerminalProgress,
} from "./terminal-progress-file";

const first = { agentId: "claude", launchId: "first", startedAt: 1 };
const second = { agentId: "claude", launchId: "second", startedAt: 2 };
const at = (minute: number) => new Date(Date.UTC(2026, 11, 12, 14, minute));
const context = (agent: TerminalProgress["agent"], minute = 0) => ({
	terminalId: "t-1",
	workspaceId: "ws-1",
	agent,
	now: at(minute),
});

describe("mergeProgress", () => {
	test("moving from phase 6 to 9 keeps the PR of phase 6", () => {
		const six = mergeProgress(
			null,
			{
				plan: "plate",
				phase: { current: 6 },
				state: "waiting-for-merge",
				ref: { kind: "pr", id: "531", repo: "SolumFlow/solumflow-platform" },
			},
			context(first),
		);
		const nine = mergeProgress(
			six,
			{ phase: { current: 9 }, state: "working" },
			context(first, 5),
		);
		expect(nine.phase?.current).toBe(9);
		expect(nine.ref).toBeNull();
		expect(nine.earlier).toEqual([
			{
				plan: "plate",
				phase: 6,
				state: "waiting-for-merge",
				ref: { kind: "pr", id: "531", repo: "SolumFlow/solumflow-platform" },
				at: at(0).toISOString(),
			},
		]);
	});

	test("a later agent in the terminal starts over", () => {
		const old = mergeProgress(
			null,
			{ plan: "plate", phase: { current: 6 }, state: "done", step: "Finished" },
			context(first),
		);
		const next = mergeProgress(old, { step: "Reading" }, context(second, 1));
		expect(next).toMatchObject({
			agent: second,
			plan: null,
			phase: null,
			state: null,
			step: "Reading",
			earlier: [],
		});
	});

	test("a report for another plan drops the phase, state and step", () => {
		const old = mergeProgress(
			null,
			{ plan: "plate", phase: { current: 6 }, step: "Tests" },
			context(first),
		);
		expect(mergeProgress(old, { plan: "ai" }, context(first, 1))).toMatchObject(
			{ plan: "ai", phase: null, step: null },
		);
	});
});

const dirs: string[] = [];
afterEach(async () => {
	await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true })));
});

test("each terminal has its own file, and clearing one leaves the other", async () => {
	const gitDir = await mkdtemp(join(tmpdir(), "terminal-progress-"));
	dirs.push(gitDir);
	const one = mergeProgress(null, { plan: "plate" }, context(first));
	await writeTerminalProgress(gitDir, one);
	await writeTerminalProgress(gitDir, { ...one, terminalId: "t-2" });
	expect(
		(await readAllTerminalProgress(gitDir))
			.map((item) => item.terminalId)
			.sort(),
	).toEqual(["t-1", "t-2"]);
	await removeTerminalProgress(gitDir, "t-1");
	expect(
		(await readAllTerminalProgress(gitDir)).map((item) => item.terminalId),
	).toEqual(["t-2"]);
});

test("a record keeps the plan and phase only of the agent that reported them", async () => {
	const gitDir = await mkdtemp(join(tmpdir(), "terminal-progress-"));
	dirs.push(gitDir);
	await writeTerminalProgress(
		gitDir,
		mergeProgress(
			null,
			{ plan: "plate", phase: { current: 13, total: null, name: null } },
			context(first),
		),
	);
	expect(await reportedPlanOf(gitDir, "t-1", first)).toEqual({
		plan: "plate",
		phase: 13,
	});
	expect(await reportedPlanOf(gitDir, "t-1", second)).toBeNull();
	expect(await reportedPlanOf(gitDir, "t-1", null)).toBeNull();
});
