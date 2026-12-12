import { expect, test } from "bun:test";
import {
	checkQueueSnapshotSchema,
	ENTRY_ID_PATTERN,
} from "./check-queue-schema";

test("an entry id is a computer and a process, optionally with the time it started waiting", () => {
	expect(ENTRY_ID_PATTERN.test("paradev-test:4821")).toBe(true);
	expect(ENTRY_ID_PATTERN.test("paradev-test:4821.1765540000000")).toBe(true);
	expect(ENTRY_ID_PATTERN.test("paradev-test:4821.")).toBe(false);
	expect(ENTRY_ID_PATTERN.test("paradev-test:4821.17a")).toBe(false);
	expect(ENTRY_ID_PATTERN.test("paradev-test:../x")).toBe(false);
});

test("an attempt may carry its run, steps and cause; an older producer's attempt still reads", () => {
	const computer = (recent: unknown[]) => ({
		version: 1,
		measuredAt: "2026-12-12T10:00:00Z",
		computers: [
			{
				id: "paradev-test",
				name: "Testserver",
				kind: "linux",
				reachable: true,
				measuredAt: "2026-12-12T10:00:00Z",
				recent,
			},
		],
	});
	const old = {
		task: "pr",
		label: "PR #503",
		outcome: "failed",
		startedAt: "2026-12-12T09:00:00Z",
	};
	const parsed = checkQueueSnapshotSchema.parse(
		computer([
			old,
			{
				...old,
				runId: "run-7",
				attempt: 2,
				testedCommit: "bbce834",
				pr: 503,
				steps: [
					{ name: "typecheck", outcome: "passed", minutes: 3 },
					{
						name: "e2e part 1 of 3",
						outcome: "failed",
						firstError: "could not start: port 5400 in use",
					},
				],
				cause: "A previous run still held the port.",
			},
		]),
	);
	const [first, second] = parsed.computers[0]?.recent ?? [];
	expect(first?.steps).toEqual([]);
	expect(first?.runId).toBeNull();
	expect(second?.attempt).toBe(2);
	expect(second?.steps[1]).toEqual({
		name: "e2e part 1 of 3",
		outcome: "failed",
		minutes: null,
		firstError: "could not start: port 5400 in use",
	});
});
