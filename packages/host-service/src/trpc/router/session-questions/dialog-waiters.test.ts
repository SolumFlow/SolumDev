import { expect, test } from "bun:test";
import { DialogWaiters } from "./dialog-waiters";

test("an answer between two polls goes to the next poll", async () => {
	const waiters = new DialogWaiters(1000);
	expect(await waiters.wait("set", { timeoutMs: 1 })).toBeNull();
	const delivered = waiters.deliver("set", ["Yes"]);
	expect(await waiters.wait("set", { timeoutMs: 1000 })).toEqual(["Yes"]);
	expect(await delivered).toBe(true);
	waiters.dispose();
});

test("an answer is not delivered when the hook does not come back", async () => {
	const waiters = new DialogWaiters(5);
	const changes: boolean[] = [];
	const onAttendedChanged = () => changes.push(waiters.isAttended("set"));
	const stop = new AbortController();
	const waiting = waiters.wait("set", {
		timeoutMs: 1000,
		signal: stop.signal,
		onAttendedChanged,
	});
	stop.abort();
	expect(await waiting).toBeNull();
	expect(await waiters.deliver("set", ["Yes"])).toBe(false);
	expect(changes).toEqual([true, false]);
});
