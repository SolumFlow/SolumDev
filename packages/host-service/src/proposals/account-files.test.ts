import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import {
	MAX_FILE_BYTES,
	readAccountFile,
	updateAccountFile,
} from "./account-files";

const schema = z.object({ text: z.string() });
let dir = "";

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "account-files-"));
});
afterEach(() => rm(dir, { recursive: true, force: true }));

test("a value that could not be read back is refused, and the old one stays", async () => {
	const path = join(dir, "notes.json");
	const save = (text: string) =>
		updateAccountFile(path, schema, { text: "" }, () => ({
			value: { text },
			result: undefined,
		}));
	await save("kept");
	await expect(save("x".repeat(MAX_FILE_BYTES))).rejects.toThrow("too large");
	expect(await readAccountFile(path, schema)).toEqual({
		kind: "ok",
		value: { text: "kept" },
	});
});
