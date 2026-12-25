import { expect, test } from "bun:test";
import {
	mkdirSync,
	mkdtempSync,
	readdirSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { forgetAgentHookReports } from "./forget-agent-hook-reports";

test("removes only the reports of the given terminals", async () => {
	const home = mkdtempSync(join(tmpdir(), "agent-hook-reports-"));
	const reports = join(home, "agent-hook-reports");
	try {
		mkdirSync(reports);
		for (const name of ["t1", "t2"]) writeFileSync(join(reports, name), "x");
		writeFileSync(join(home, "local.db"), "x");
		await forgetAgentHookReports(["t1", "never-reported", "../local.db"], home);
		expect(readdirSync(reports)).toEqual(["t2"]);
		expect(readdirSync(home).sort()).toEqual([
			"agent-hook-reports",
			"local.db",
		]);
	} finally {
		rmSync(home, { recursive: true, force: true });
	}
});
