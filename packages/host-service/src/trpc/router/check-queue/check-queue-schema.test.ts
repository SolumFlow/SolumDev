import { expect, test } from "bun:test";
import { ENTRY_ID_PATTERN } from "./check-queue-schema";

test("an entry id is a computer and a process, optionally with the time it started waiting", () => {
	expect(ENTRY_ID_PATTERN.test("paradev-test:4821")).toBe(true);
	expect(ENTRY_ID_PATTERN.test("paradev-test:4821.1765540000000")).toBe(true);
	expect(ENTRY_ID_PATTERN.test("paradev-test:4821.")).toBe(false);
	expect(ENTRY_ID_PATTERN.test("paradev-test:4821.17a")).toBe(false);
	expect(ENTRY_ID_PATTERN.test("paradev-test:../x")).toBe(false);
});
