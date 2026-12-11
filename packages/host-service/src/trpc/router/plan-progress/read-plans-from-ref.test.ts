import { afterEach, expect, test } from "bun:test";
import { buildPlansFromFiles } from "./build-plans-from-files";
import { phaseFile, planFile, planRepoFixture } from "./plan-repo-fixture";
import {
	readPlanFilesAtCommit,
	resolveCommitSha,
	resolvePlansRef,
} from "./read-plans-from-ref";

const fixture = planRepoFixture();
afterEach(() => fixture.cleanup());

test("reads the plans of origin/dev and leaves the archive out", async () => {
	const { repo } = await fixture.repoWithDev({
		"plans/261201-a/plan.md": planFile("Plan A"),
		"plans/261201-a/phase-01-first.md": phaseFile(1, "completed"),
		"plans/261201-a/phase-02-second.md": phaseFile(2, "pending"),
		"plans/261201-a/reports/notes.md": "not a plan file",
		"plans/261202-b/plan.md": planFile("Plan B"),
		"plans/archief/261101-old/plan.md": planFile("Old"),
	});

	const ref = await resolvePlansRef(repo);
	expect(ref).toBe("origin/dev");
	const files = await readPlanFilesAtCommit(
		repo,
		await resolveCommitSha(repo, ref as string),
	);
	const plans = buildPlansFromFiles(files);

	expect([...plans.keys()].sort()).toEqual(["261201-a", "261202-b"]);
	expect(
		plans.get("261201-a")?.phases.map((phase) => [phase.n, phase.status]),
	).toEqual([
		[1, "completed"],
		[2, "pending"],
	]);
});

test("a repository without a remote has no plans ref", async () => {
	const dir = await fixture.tempDir();
	const { simpleGit } = await import("simple-git");
	await simpleGit(dir).init();
	expect(await resolvePlansRef(dir)).toBeNull();
});
