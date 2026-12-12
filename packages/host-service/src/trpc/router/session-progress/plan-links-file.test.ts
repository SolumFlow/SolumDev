import { expect, test } from "bun:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	planLinksPath,
	readPlanLinks,
	recordPlanLink,
} from "./plan-links-file";

test("a second link of the same PR adds its phases instead of a new entry", async () => {
	const dir = await mkdtemp(join(tmpdir(), "plan-links-"));
	try {
		const path = planLinksPath(dir);
		await recordPlanLink(path, {
			plan: "plate",
			phases: [8],
			repo: "A/b",
			number: 522,
		});
		await recordPlanLink(path, {
			plan: "Plate",
			phases: [4],
			repo: "a/B",
			number: 522,
		});
		await recordPlanLink(path, {
			plan: "plate",
			phases: [8],
			repo: "A/b",
			number: 530,
		});
		const links = await readPlanLinks(path);
		expect(links.map(({ number, phases }) => ({ number, phases }))).toEqual([
			{ number: 522, phases: [4, 8] },
			{ number: 530, phases: [8] },
		]);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test("an unreadable links file is kept aside instead of being overwritten", async () => {
	const dir = await mkdtemp(join(tmpdir(), "plan-links-"));
	try {
		const path = planLinksPath(dir);
		await recordPlanLink(path, {
			plan: "plate",
			phases: [1],
			repo: null,
			number: 1,
		});
		await writeFile(path, '{"version":2,"links":[]}');
		await recordPlanLink(path, {
			plan: "plate",
			phases: [2],
			repo: null,
			number: 2,
		});
		expect(await readFile(`${path}.broken`, "utf8")).toContain('"version":2');
		expect((await readPlanLinks(path)).map((link) => link.number)).toEqual([2]);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});
