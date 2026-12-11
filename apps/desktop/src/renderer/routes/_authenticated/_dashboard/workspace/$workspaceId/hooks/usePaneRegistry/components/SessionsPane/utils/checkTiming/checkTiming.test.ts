import { expect, test } from "bun:test";
import type { SessionCheck } from "../deriveSessionRows";
import { checkTiming } from "./checkTiming";

const SINCE = "2026-12-10T18:33:54Z";
const at = Date.parse(SINCE);

function check(overrides: Partial<SessionCheck>): SessionCheck {
	return {
		name: "e2e",
		state: "running",
		position: undefined,
		since: SINCE,
		stale: false,
		...overrides,
	};
}

test("a queued or running check counts from when it started", () => {
	expect(checkTiming(check({ state: "queued" }))).toEqual({
		kind: "queued",
		at,
	});
	expect(checkTiming(check({}))).toEqual({ kind: "running", at });
});

test("a stale check says it has gone quiet", () => {
	expect(checkTiming(check({ stale: true }))).toEqual({ kind: "stale", at });
});

test("a passed or failed check reports when it ended", () => {
	expect(checkTiming(check({ state: "failed" }))).toEqual({
		kind: "finished",
		at,
	});
});

test("a missing or broken time is unknown", () => {
	expect(checkTiming(check({ since: null }))).toEqual({ kind: "unknown" });
	expect(checkTiming(check({ since: "soon" }))).toEqual({ kind: "unknown" });
});
