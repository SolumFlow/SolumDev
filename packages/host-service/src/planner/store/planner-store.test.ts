import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openBunPlannerDatabase } from "./open-bun-planner-database";
import { STORE_CASES } from "./planner-store-behaviour";

const root = mkdtempSync(join(tmpdir(), "planner-store-bun-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe("planner store on bun:sqlite", () => {
	let n = 0;
	for (const [name, run] of Object.entries(STORE_CASES)) {
		test(name, async () => {
			n += 1;
			const path = join(root, `case-${n}`, "planner.db");
			await run(
				() => openBunPlannerDatabase(path),
				(ok, what) => expect([what, ok]).toEqual([what, true]),
			);
		});
	}

	test("the folder is private and the file is the owner's only", async () => {
		const path = join(root, "private", "planner.db");
		const db = await openBunPlannerDatabase(path);
		db.close();
		expect(statSync(join(root, "private")).mode & 0o777).toBe(0o700);
		expect(statSync(path).mode & 0o777).toBe(0o600);
	});
});
