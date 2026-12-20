import { afterEach, beforeEach, expect, mock, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { withLocalHostService } from "../../../lib/host/test-helpers";
import claimCommand from "./claim/command";
import finishCommand from "./finish/command";
import recordCommand from "./record/command";

const round = {
	week: "2026-12-14",
	reportKey: "team_2026-12-14_weekly",
	research: null as unknown,
};
let answer: () => Promise<unknown> = async () => ({});
const claim = mock((_: unknown) => answer());
const recordResearch = mock((_: unknown) => answer());
const recordTask = mock((_: unknown) => answer());
const finish = mock((_: unknown) => answer());
withLocalHostService("org-1", {
	"proposals.rounds.claim": claim as never,
	"proposals.rounds.recordResearch": recordResearch as never,
	"proposals.rounds.recordTask": recordTask as never,
	"proposals.rounds.finish": finish as never,
});

const savedTerminal = process.env.SUPERSET_TERMINAL_ID;
let dir = "";

async function invoke(
	command: { run: (input: never) => unknown },
	options: Record<string, unknown>,
): Promise<string> {
	const result = (await command.run({
		ctx: { config: { organizationId: "org-1" }, bearer: "bearer" },
		args: {},
		options,
		signal: new AbortController().signal,
	} as never)) as { message: string; data: { hint: string } };
	expect(result.data.hint).toBe(result.message);
	return result.message;
}

beforeEach(async () => {
	for (const call of [claim, recordResearch, recordTask, finish]) {
		call.mockClear();
	}
	process.env.SUPERSET_TERMINAL_ID = "term-env";
	dir = await mkdtemp(join(tmpdir(), "round-"));
});
afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
	if (savedTerminal === undefined) delete process.env.SUPERSET_TERMINAL_ID;
	else process.env.SUPERSET_TERMINAL_ID = savedTerminal;
});

test("a claim names the terminal as holder and says what to do next", async () => {
	answer = async () => ({
		kind: "claimed",
		claimId: "c-1",
		next: "task",
		round,
	});
	expect(await invoke(claimCommand, { minutes: 60 })).toMatch(
		/claim c-1.*--task-id/,
	);
	expect(claim).toHaveBeenLastCalledWith({
		holder: "term-env",
		leaseMinutes: 60,
	});

	answer = async () => ({ kind: "running", round });
	expect(await invoke(claimCommand, {})).toContain("Stop here");
});

test("recorded research says which proposals to offer and which to leave out", async () => {
	const path = join(dir, "report.json");
	await writeFile(path, '{"title":"Week 51"}');
	answer = async () => ({
		kind: "ok",
		next: "report",
		round: {
			...round,
			research: {
				compared: false,
				offered: [{ title: "New idea" }],
				skipped: [{ title: "Old idea", skipped: "declined" }],
			},
		},
	});
	const message = await invoke(recordCommand, { claim: "c-1", research: path });
	expect(recordResearch).toHaveBeenLastCalledWith({
		claimId: "c-1",
		report: { title: "Week 51" },
	});
	expect(message).toContain("Offer: New idea");
	expect(message).toContain("Leave out (declined): Old idea");
	expect(message).toContain("Compare with the tasks yourself");
});

test("one step at a time, and a task only with its key", async () => {
	for (const options of [
		{},
		{ taskId: "t-1" },
		{ key: "a", taskId: "t-1", reportId: "r-1" },
	]) {
		await expect(
			invoke(recordCommand, { claim: "c-1", ...options }),
		).rejects.toThrow("one step at a time");
	}
	expect(recordTask).not.toHaveBeenCalled();
});

test("a lost round and a missing step end with an error", async () => {
	answer = async () => ({ kind: "lost" });
	await expect(invoke(finishCommand, { claim: "c-1" })).rejects.toThrow(
		"no longer holds the round",
	);
	answer = async () => ({ kind: "not-yet", next: "report", round });
	await expect(invoke(finishCommand, { claim: "c-1" })).rejects.toThrow(
		"An earlier step is missing",
	);
});

test("names a host that is too old", async () => {
	answer = async () => {
		throw new Error('No procedure found on path "proposals.rounds.claim"');
	};
	await expect(invoke(claimCommand, {})).rejects.toThrow("too old");
});
