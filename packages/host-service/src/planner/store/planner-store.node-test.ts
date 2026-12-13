import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { openNodePlannerDatabase } from "./open-node-planner-database.ts";
import { STORE_CASES } from "./planner-store-behaviour.ts";

const root = mkdtempSync(join(tmpdir(), "planner-store-node-"));
after(() => rmSync(root, { recursive: true, force: true }));

let n = 0;
for (const [name, run] of Object.entries(STORE_CASES)) {
	test(`better-sqlite3: ${name}`, async () => {
		n += 1;
		const path = join(root, `case-${n}`, "planner.db");
		await run(
			() => openNodePlannerDatabase(path),
			(ok, what) => assert.equal(ok, true, what),
		);
	});
}
