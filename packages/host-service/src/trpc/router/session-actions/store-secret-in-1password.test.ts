import { describe, expect, test } from "bun:test";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	createOpRunner,
	storeSecretIn1Password,
} from "./store-secret-in-1password";

const SECRET = "sk-live-do-not-log-4242";
const TARGET = {
	vault: "Solumdev",
	item: "Mail provider",
	field: "credential",
};

function fakeOp(existingItem: boolean, createExit = 0) {
	const dir = mkdtempSync(join(tmpdir(), "fake-op-"));
	const log = join(dir, "calls.log");
	const script = join(dir, "op");
	writeFileSync(
		script,
		`#!/bin/sh
printf 'ARGS %s\\n' "$*" >> "${log}"
printf 'ENV %s\\n' "$(env)" >> "${log}"
if [ "$2" = "get" ]; then exit ${existingItem ? 0 : 1}; fi
template=""
while [ $# -gt 0 ]; do
	if [ "$1" = "--template" ]; then template="$2"; fi
	shift
done
if [ -z "$template" ]; then
	echo "[ERROR] provide the item category with '--category' flag" >&2
	exit 1
fi
input=$(cat "$template")
printf 'STDIN %s\\n' "$input" >> "${log}"
if [ ${createExit} -ne 0 ]; then echo "[ERROR] vault not found: $input" >&2; fi
exit ${createExit}
`,
	);
	chmodSync(script, 0o755);
	return {
		runOp: createOpRunner(script, { PATH: process.env.PATH ?? "" }),
		log,
	};
}

describe("storeSecretIn1Password", () => {
	test("sends the value only over stdin and returns only the reference", async () => {
		const { runOp, log } = fakeOp(false);

		const ref = await storeSecretIn1Password(TARGET, SECRET, runOp);

		expect(ref).toBe("op://Solumdev/Mail provider/credential");
		const calls = readFileSync(log, "utf8");
		const argsAndEnv = calls
			.split("\n")
			.filter((line) => line.startsWith("ARGS") || line.startsWith("ENV"))
			.join("\n");
		expect(argsAndEnv).not.toContain(SECRET);
		const stdin = calls
			.split("\n")
			.filter((line) => line.startsWith("STDIN {"))
			.map((line) => JSON.parse(line.slice("STDIN ".length)));
		expect(stdin).toEqual([
			{
				title: "Mail provider",
				category: "API_CREDENTIAL",
				fields: [
					{
						id: "credential",
						type: "CONCEALED",
						label: "credential",
						value: SECRET,
					},
				],
			},
		]);
	});

	test("refuses an item that already exists", async () => {
		const { runOp, log } = fakeOp(true);
		await expect(storeSecretIn1Password(TARGET, SECRET, runOp)).rejects.toThrow(
			'An item named "Mail provider" already exists',
		);
		expect(readFileSync(log, "utf8")).not.toContain(SECRET);
	});

	test("a failing op gives its message without the value", async () => {
		const { runOp } = fakeOp(false, 1);
		const failure = storeSecretIn1Password(TARGET, SECRET, runOp);
		await expect(failure).rejects.toThrow("vault not found");
		await expect(failure).rejects.not.toThrow(SECRET);
	});
});
