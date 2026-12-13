import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { runScenario } from "./run-scenario";

const dir = join(import.meta.dir, "scenarios");
const files = readdirSync(dir)
	.filter((name) => name.endsWith(".json"))
	.sort();

describe("planner scenarios", () => {
	test("all fourteen scenarios are here", () => {
		expect(files).toHaveLength(14);
	});
	for (const file of files) {
		const raw = JSON.parse(readFileSync(join(dir, file), "utf8"));
		test(`${raw.name}: ${raw.expectation}`, async () => {
			const result = await runScenario(raw);
			expect(result.mismatches).toEqual([]);
		});
	}
});
