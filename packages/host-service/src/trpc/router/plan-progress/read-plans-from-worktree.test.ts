import { afterEach, expect, test } from "bun:test";
import { buildPlansFromFiles } from "./build-plans-from-files";
import { phaseFile, planFile, planRepoFixture } from "./plan-repo-fixture";
import {
	changedPlanFolders,
	readPlanFilesFromWorktree,
} from "./read-plans-from-worktree";

const fixture = planRepoFixture();
afterEach(() => fixture.cleanup());

test("finds the plan folders a worktree changed, committed or not", async () => {
	const { repo, git } = await fixture.repoWithDev({
		"plans/261201-a/plan.md": planFile("Plan A"),
		"plans/261201-a/phase-01-first.md": phaseFile(1, "pending"),
		"plans/261202-b/plan.md": planFile("Plan B"),
	});
	await git("checkout", "-b", "feature");
	await fixture.write(repo, {
		"plans/261202-b/phase-01-x.md": phaseFile(1, "in-progress"),
	});
	await git("add", ".");
	await git("commit", "-m", "work on b");
	await fixture.write(repo, {
		"plans/261201-a/phase-01-first.md": phaseFile(1, "completed"),
		"plans/261203-new/plan.md": planFile("New plan"),
	});

	const folders = await changedPlanFolders(repo, "origin/dev");

	expect([...folders].sort()).toEqual(["261201-a", "261202-b", "261203-new"]);
});

test("reads the given folders and every local plan from disk", async () => {
	const root = await fixture.tempDir();
	await fixture.write(root, {
		"plans/261201-a/plan.md": planFile("Plan A"),
		"plans/261201-a/phase-01-first.md": phaseFile(1, "completed"),
		"plans/261201-a/ontwerp.md": "not a phase",
		"plans/261202-b/plan.md": planFile("Plan B"),
		"plans/local/261211-local/plan.md": planFile("Local plan"),
	});

	const plans = buildPlansFromFiles(
		await readPlanFilesFromWorktree(root, ["261201-a"]),
	);

	expect([...plans.keys()].sort()).toEqual(["261201-a", "261211-local"]);
	expect(plans.get("261201-a")?.phases).toHaveLength(1);
});
