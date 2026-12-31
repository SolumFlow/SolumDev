import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const SECRET_PATTERN = /^[a-f0-9]{64}$/;

let secret = randomBytes(32);

/**
 * Keeps the secret between runs of the host: a terminal that outlives the
 * host holds the token it got when it was made.
 */
export function useStoredAttributionSecret(path: string): void {
	try {
		const stored = readFileSync(path, "utf8").trim();
		if (SECRET_PATTERN.test(stored)) {
			secret = Buffer.from(stored, "hex");
			return;
		}
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
			console.warn("[terminal-agents] could not read the token secret", error);
			return;
		}
	}
	try {
		writeFileSync(path, secret.toString("hex"), { mode: 0o600 });
	} catch (error) {
		console.warn("[terminal-agents] could not keep the token secret", error);
	}
}

export function issueAttributionToken(terminalId: string): string {
	return createHmac("sha256", secret).update(terminalId).digest("hex");
}

export function verifyAttributionToken(
	terminalId: string,
	token: string | undefined,
): boolean {
	if (!token || !SECRET_PATTERN.test(token)) return false;
	return timingSafeEqual(
		Buffer.from(token, "hex"),
		Buffer.from(issueAttributionToken(terminalId), "hex"),
	);
}
