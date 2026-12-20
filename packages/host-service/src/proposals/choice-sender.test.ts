import { expect, test } from "bun:test";
import { startChoiceSender } from "./choice-sender";

/** Runs what was planned, as the clock would. */
function manualTimers() {
	const clock = { now: 1_000 };
	let planned: { run: () => Promise<void>; at: number } | null = null;
	return {
		now: () => clock.now,
		plannedAt: () => planned?.at ?? null,
		schedule: (run: () => Promise<void>, delayMs: number) => {
			const entry = { run, at: clock.now + delayMs };
			planned = entry;
			return () => {
				if (planned === entry) planned = null;
			};
		},
		fire: async () => {
			const due = planned;
			if (!due) throw new Error("Nothing is planned");
			planned = null;
			clock.now = due.at;
			await due.run();
		},
	};
}

test("a start offers what still waits, and follows the hold of the next choice", async () => {
	const timers = manualTimers();
	const next: (number | null)[] = [9_000, null];
	let sent = 0;
	startChoiceSender({
		...timers,
		open: async () => ({
			retryPending: async () => [],
			nextAttemptAt: async () => next.shift() ?? null,
		}),
		onSent: () => {
			sent += 1;
		},
	});

	expect(timers.plannedAt()).toBe(1_000);
	await timers.fire();
	expect(timers.plannedAt()).toBe(9_000);
	await timers.fire();
	expect(timers.plannedAt()).toBeNull();
	expect(sent).toBe(0);
});

test("an earlier choice moves the attempt forward, a later one does not, and stop ends it", async () => {
	const timers = manualTimers();
	const sender = startChoiceSender({
		...timers,
		open: async () => null,
		onSent: () => {},
	});
	await timers.fire();

	sender.wake(9_000);
	sender.wake(12_000);
	expect(timers.plannedAt()).toBe(9_000);
	sender.wake(5_000);
	expect(timers.plannedAt()).toBe(5_000);
	sender.stop();
	sender.wake(6_000);
	expect(timers.plannedAt()).toBeNull();
});
