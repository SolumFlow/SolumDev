import { expect, test } from "bun:test";
import {
	CheckQueueReader,
	HISTORY_MS,
	UNREACHABLE_WARNING_MS,
} from "./check-queue-reader";
import type { QueueCommandResult } from "./run-queue-command";

function ok(stdout: unknown): QueueCommandResult {
	return {
		exitCode: 0,
		stdout: JSON.stringify(stdout),
		stderr: "",
		timedOut: false,
		tooLarge: false,
	};
}

function computer(
	id: string,
	at: number,
	overrides: Record<string, unknown> = {},
) {
	return {
		id,
		name: id,
		kind: "linux",
		reachable: true,
		measuredAt: new Date(at).toISOString(),
		metrics: {
			cpuPercent: 40,
			memoryPercent: 60,
			diskFreeBytes: 50,
			diskTotalBytes: 100,
		},
		lanes: [],
		...overrides,
	};
}

function snapshot(at: number, computers: unknown[], dev?: unknown) {
	return {
		version: 1,
		measuredAt: new Date(at).toISOString(),
		computers,
		...(dev ? { dev } : {}),
	};
}

function clock(start = 1_000_000) {
	let now = start;
	return {
		now: () => now,
		advance: (ms: number) => {
			now += ms;
		},
	};
}

test("a read within the reuse window answers from memory, and two at once share one run", async () => {
	const time = clock();
	let runs = 0;
	const reader = new CheckQueueReader(async () => {
		runs += 1;
		await Bun.sleep(5);
		return ok(snapshot(time.now(), [computer("a", time.now())]));
	}, time.now);
	await Promise.all([reader.read(4_000), reader.read(4_000)]);
	expect(runs).toBe(1);
	time.advance(3_000);
	await reader.read(4_000);
	expect(runs).toBe(1);
	time.advance(2_000);
	await reader.read(4_000);
	expect(runs).toBe(2);
});

test("a failed read keeps the last good snapshot and says why", async () => {
	const time = clock();
	const results: QueueCommandResult[] = [
		ok(snapshot(time.now(), [computer("a", time.now())])),
		{
			exitCode: 2,
			stdout: "",
			stderr: "ssh: no route",
			timedOut: false,
			tooLarge: false,
		},
		ok({ version: 2 }),
		{ exitCode: 124, stdout: "", stderr: "", timedOut: true, tooLarge: false },
	];
	const reader = new CheckQueueReader(
		async () => results.shift() as QueueCommandResult,
		time.now,
	);
	const first = await reader.read(0);
	expect(first.error).toBeNull();
	const second = await reader.read(0);
	expect(second.error).toBe("ssh: no route");
	expect(second.snapshot?.computers[0]?.id).toBe("a");
	expect((await reader.read(0)).error).toContain("unknown shape");
	expect((await reader.read(0)).error).toBe("The read command took too long");
});

test("the history keeps one point per measurement for a quarter of an hour", async () => {
	const time = clock();
	let measuredAt = time.now();
	const reader = new CheckQueueReader(
		async () => ok(snapshot(time.now(), [computer("a", measuredAt)])),
		time.now,
	);
	await reader.read(0);
	await reader.read(0);
	expect((await reader.read(0)).history.a).toHaveLength(1);
	for (let i = 0; i < 200; i++) {
		time.advance(5_000);
		measuredAt = time.now();
		await reader.read(0);
	}
	const points = (await reader.read(0)).history.a ?? [];
	expect(points.length).toBe(HISTORY_MS / 5_000 + 1);
	expect(time.now() - (points[0]?.at ?? 0)).toBeLessThanOrEqual(HISTORY_MS);
});

test("warnings: a computer away for ten minutes, a nearly full disk, a red dev", async () => {
	const time = clock();
	let away = false;
	const reader = new CheckQueueReader(
		async () =>
			ok(
				snapshot(
					time.now(),
					[
						computer("server", time.now(), {
							reachable: !away,
							metrics: away ? null : undefined,
						}),
						computer("mac", time.now(), {
							metrics: {
								cpuPercent: 10,
								memoryPercent: 10,
								diskFreeBytes: 9,
								diskTotalBytes: 100,
							},
						}),
					],
					{ state: "red", commit: "abc", since: null },
				),
			),
		time.now,
	);
	await reader.read(0);
	expect(reader.warnings().map((warning) => warning.kind)).toEqual([
		"low-disk",
		"dev-red",
	]);
	away = true;
	await reader.read(0);
	time.advance(UNREACHABLE_WARNING_MS - 1);
	await reader.read(0);
	expect(reader.warnings().some((w) => w.kind === "unreachable")).toBe(false);
	time.advance(1);
	await reader.read(0);
	expect(reader.warnings()[0]).toMatchObject({
		kind: "unreachable",
		computerId: "server",
	});
	away = false;
	await reader.read(0);
	expect(reader.warnings().some((w) => w.kind === "unreachable")).toBe(false);
});
