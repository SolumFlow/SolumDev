import { beforeEach, describe, expect, test } from "bun:test";
import { SharedShellEnv } from "./shared-shell-env.ts";

type ShellEnv = Record<string, string>;
interface Read {
	promise: Promise<ShellEnv>;
	resolve: (env: ShellEnv) => void;
	reject: (error: Error) => void;
}

function pendingRead(): Read {
	let resolve: Read["resolve"] = () => {};
	let reject: Read["reject"] = () => {};
	const promise = new Promise<ShellEnv>((onResolve, onReject) => {
		resolve = onResolve;
		reject = onReject;
	});
	return { promise, resolve, reject };
}

const MINUTE = 60_000;

let now: number;
let reads: Read[];
let shared: SharedShellEnv;

beforeEach(() => {
	now = 1_000;
	reads = [];
	shared = new SharedShellEnv(
		() => {
			const read = pendingRead();
			reads.push(read);
			return read.promise;
		},
		() => now,
	);
});

async function readFirst(env: ShellEnv) {
	const first = shared.get();
	reads[0]?.resolve(env);
	await first;
}

describe("SharedShellEnv", () => {
	test("gives ten callers at once the result of one read", async () => {
		const callers = Array.from({ length: 10 }, () => shared.get());
		expect(reads).toHaveLength(1);
		reads[0]?.resolve({ PATH: "/bin" });
		expect(await Promise.all(callers)).toEqual(
			Array.from({ length: 10 }, () => ({ PATH: "/bin" })),
		);
	});

	test("returns an aged value at once and replaces it with one read", async () => {
		await readFirst({ PATH: "/old" });
		now += 5 * MINUTE;
		expect(await Promise.all([shared.get(), shared.get()])).toEqual([
			{ PATH: "/old" },
			{ PATH: "/old" },
		]);
		expect(reads).toHaveLength(2);
		reads[1]?.resolve({ PATH: "/new" });
		await reads[1]?.promise;
		expect(await shared.get()).toEqual({ PATH: "/new" });
		expect(reads).toHaveLength(2);
	});

	test("does not read again right after a failure", async () => {
		const first = shared.get();
		reads[0]?.reject(new Error("no shell"));
		await expect(first).rejects.toThrow("no shell");
		await expect(shared.get()).rejects.toThrow("no shell");
		expect(reads).toHaveLength(1);
		now += 10_000;
		void shared.get();
		expect(reads).toHaveLength(2);
	});

	test("keeps the aged value when the read that replaces it fails", async () => {
		await readFirst({ PATH: "/old" });
		now += 5 * MINUTE;
		await shared.get();
		reads[1]?.reject(new Error("no shell"));
		await reads[1]?.promise.catch(() => {});
		expect(await shared.get()).toEqual({ PATH: "/old" });
		expect(reads).toHaveLength(2);
	});

	test("ignores a read that started before a clear", async () => {
		const before = shared.get();
		shared.clear();
		const after = shared.get();
		expect(reads).toHaveLength(2);
		reads[1]?.resolve({ PATH: "/new" });
		await after;
		reads[0]?.resolve({ PATH: "/old" });
		await before;
		expect(await shared.get()).toEqual({ PATH: "/new" });
	});

	test("gives each caller its own copy", async () => {
		await readFirst({ PATH: "/bin" });
		(await shared.get()).PATH = "/changed";
		expect(await shared.get()).toEqual({ PATH: "/bin" });
	});
});
