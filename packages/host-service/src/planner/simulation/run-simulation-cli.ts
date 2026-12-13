import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { runScenario } from "./run-scenario";

const dir = join(import.meta.dir, "scenarios");
const only = process.argv.slice(2);
let failed = 0;
for (const file of readdirSync(dir)
	.filter((name) => name.endsWith(".json"))
	.sort()) {
	const raw = JSON.parse(readFileSync(join(dir, file), "utf8"));
	if (only.length > 0 && !only.includes(raw.name)) continue;
	const result = await runScenario(raw);
	const ok = result.mismatches.length === 0;
	if (!ok) failed += 1;
	console.log(`${ok ? "PASS" : "FAIL"} ${result.name}: ${result.expectation}`);
	for (const line of result.lines) console.log(line);
	for (const mismatch of result.mismatches) console.log(`    ✗ ${mismatch}`);
	console.log("");
}
console.log(
	failed === 0
		? "All scenarios pass. They ran on temporary databases only."
		: `${failed} scenario(s) failed.`,
);
process.exit(failed === 0 ? 0 : 1);
