import { describe, expect, test } from "bun:test";
import { OLD_HOST, queueStatusOf, statusOrOldHost } from "./queueStatusOf";

describe("statusOrOldHost", () => {
	test("a host without the procedure is an old host, not a project without a queue", async () => {
		const status = await statusOrOldHost(async () => {
			throw new Error('No procedure found on path "checkQueue.status"');
		});
		expect(status).toEqual(OLD_HOST);
	});

	test("any other failure stays a failure", async () => {
		await expect(
			statusOrOldHost(async () => {
				throw new Error("fetch failed");
			}),
		).rejects.toThrow("fetch failed");
	});

	test("the host's own answer passes through", async () => {
		expect(await statusOrOldHost(async () => ({ state: "none" }))).toEqual({
			state: "none",
		});
	});
});

describe("queueStatusOf", () => {
	test("without a host the queue is unreadable, with no message of its own", () => {
		expect(
			queueStatusOf({ hasHost: false, answer: undefined, failure: null }),
		).toEqual({ state: "unreadable", message: null });
	});

	test("a failed first read says why", () => {
		expect(
			queueStatusOf({
				hasHost: true,
				answer: undefined,
				failure: "fetch failed",
			}),
		).toEqual({ state: "unreadable", message: "fetch failed" });
	});

	test("the last answer stays when a later read fails", () => {
		expect(
			queueStatusOf({
				hasHost: true,
				answer: { state: "none" },
				failure: "fetch failed",
			}),
		).toEqual({ state: "none" });
	});

	test("the three reasons for an empty tab stay apart", () => {
		const reasons = [
			queueStatusOf({
				hasHost: true,
				answer: { state: "none" },
				failure: null,
			}),
			queueStatusOf({ hasHost: true, answer: OLD_HOST, failure: null }),
			queueStatusOf({ hasHost: true, answer: undefined, failure: "timeout" }),
		].map((status) => status?.state);
		expect(reasons).toEqual(["none", "old-host", "unreadable"]);
	});

	test("nothing is known while the first read runs", () => {
		expect(
			queueStatusOf({ hasHost: true, answer: undefined, failure: null }),
		).toBeUndefined();
	});
});
