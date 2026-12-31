import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	issueAttributionToken,
	useStoredAttributionSecret,
	verifyAttributionToken,
} from "./attribution-token";

test("attribution tokens authorize only their owning terminal", () => {
	const token = issueAttributionToken("terminal-a");
	expect(verifyAttributionToken("terminal-a", token)).toBe(true);
	expect(verifyAttributionToken("terminal-b", token)).toBe(false);
	for (const invalid of [
		undefined,
		"",
		"a".repeat(64),
		token.slice(1),
		"z".repeat(64),
	]) {
		expect(verifyAttributionToken("terminal-a", invalid)).toBe(false);
	}
});

test("a token stays valid when the host starts again", () => {
	const dir = mkdtempSync(join(tmpdir(), "attribution-token-"));
	const [first, other] = [join(dir, "first"), join(dir, "other")];
	writeFileSync(other, "0".repeat(64));
	try {
		useStoredAttributionSecret(first);
		expect(statSync(first).mode & 0o777).toBe(0o600);
		const token = issueAttributionToken("terminal-a");
		useStoredAttributionSecret(other);
		expect(verifyAttributionToken("terminal-a", token)).toBe(false);
		useStoredAttributionSecret(first);
		expect(verifyAttributionToken("terminal-a", token)).toBe(true);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
