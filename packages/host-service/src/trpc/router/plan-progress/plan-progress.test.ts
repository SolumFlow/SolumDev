import { Database } from "bun:sqlite";
import { afterEach, expect, test } from "bun:test";
import { join, resolve } from "node:path";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import type { HostDb } from "../../../db";
import * as schema from "../../../db/schema";
import { projects, workspaces } from "../../../db/schema";
import { updateActions } from "../session-actions/actions-file";
import { cachedPlanProgress, listPlanProgress } from "./plan-progress";
import { phaseFile, planFile, planRepoFixture } from "./plan-repo-fixture";
import { runGit } from "./run-git";

const MIGRATIONS_FOLDER = resolve(import.meta.dir, "../../../../drizzle");
const fixture = planRepoFixture();
afterEach(() => fixture.cleanup());

function database(repoPath: string): HostDb {
	const sqlite = new Database(":memory:");
	const bunDb = drizzle(sqlite, { schema });
	migrate(bunDb, { migrationsFolder: MIGRATIONS_FOLDER });
	const db = bunDb as unknown as HostDb;
	db.insert(projects).values({ id: "p-1", repoPath }).run();
	db.insert(workspaces)
		.values({
			id: "ws-1",
			projectId: "p-1",
			worktreePath: repoPath,
			branch: "dev",
			name: "main",
		})
		.run();
	return db;
}

test("lists plans with an open phase or an open action, not finished ones", async () => {
	const { repo } = await fixture.repoWithDev({
		"plans/261201-open/plan.md": planFile("Open plan"),
		"plans/261201-open/phase-01-a.md": phaseFile(1, "in-progress"),
		"plans/261202-done/plan.md": planFile("Done plan"),
		"plans/261202-done/phase-01-a.md": phaseFile(1, "completed"),
		"plans/261203-waits/plan.md": planFile("Waits on the user", "completed"),
	});
	await updateActions(
		join(repo, ".git", "paradev", "actions.json"),
		async () => ({
			actions: [
				{
					id: "a-1",
					projectId: "p-1",
					workspaceId: "ws-1",
					terminalId: "t-1",
					createdAt: Date.now(),
					createdBy: "agent",
					status: "open",
					ready: true,
					title: "Publish",
					plan: "261203-waits",
				},
			],
			result: undefined,
		}),
	);

	const result = await listPlanProgress({ db: database(repo) }, "p-1");

	expect(result.asOf?.ref).toBe("origin/dev");
	expect(result.plans.map((plan) => plan.key)).toEqual([
		"261203-waits",
		"261201-open",
	]);
});

test("an unknown project is not found", async () => {
	const { repo } = await fixture.repoWithDev({});
	await expect(
		listPlanProgress({ db: database(repo) }, "nope"),
	).rejects.toThrow("Project not found");
});

test("a recent answer comes from the cache, an old one is read again", async () => {
	const { repo } = await fixture.repoWithDev({
		"plans/261201-open/plan.md": planFile("Open plan"),
		"plans/261201-open/phase-01-a.md": phaseFile(1, "pending"),
	});
	const db = database(repo);
	let clock = 1_000_000;
	const now = () => clock;
	await cachedPlanProgress({ db }, "p-1", now);
	await fixture.write(repo, {
		"plans/261201-open/phase-01-a.md": phaseFile(1, "in-progress"),
	});

	const cached = await cachedPlanProgress({ db }, "p-1", now);
	expect(cached.plans[0]?.phases[0]?.status).toBe("pending");

	clock += 120_000;
	const fresh = await cachedPlanProgress({ db }, "p-1", now);
	expect(fresh.plans[0]?.phases[0]?.status).toBe("in-progress");
});

test("a finished plan stays while a workspace of it is left, and says whether that is in dev", async () => {
	const { repo, git } = await fixture.repoWithDev({
		"plans/261204-merged/plan.md": planFile("Merged plan"),
		"plans/261204-merged/phase-01-a.md": phaseFile(1, "completed"),
		"plans/261205-open/plan.md": planFile("Open plan"),
		"plans/261205-open/phase-01-a.md": phaseFile(1, "in-progress"),
	});
	const merged = await fixture.tempDir();
	await git("worktree", "add", "-b", "feature-merged", join(merged, "wt"));
	const ahead = await fixture.tempDir();
	await git("worktree", "add", "-b", "feature-ahead", join(ahead, "wt"));
	await fixture.write(join(ahead, "wt"), {
		"plans/261205-open/phase-01-a.md": phaseFile(1, "completed"),
	});
	await runGit(join(ahead, "wt"), ["commit", "-am", "tick"]);
	const db = database(repo);
	db.insert(workspaces)
		.values([
			{
				id: "ws-merged",
				projectId: "p-1",
				worktreePath: join(merged, "wt"),
				branch: "feature-merged",
				name: "merged",
			},
			{
				id: "ws-ahead",
				projectId: "p-1",
				worktreePath: join(ahead, "wt"),
				branch: "feature-ahead",
				name: "ahead",
			},
		])
		.run();
	await fixture.write(repo, {
		"plans/261204-merged/plan.md": `${planFile("Merged plan").replace("status: in-progress", "status: in-progress\nbranch: feature-merged")}`,
	});
	await git("commit", "-am", "branch");
	await git("push", "origin", "dev");
	await runGit(join(merged, "wt"), ["merge", "--ff-only", "dev"]);

	const result = await listPlanProgress({ db }, "p-1");

	const byKey = new Map(result.plans.map((plan) => [plan.key, plan]));
	expect(byKey.get("261204-merged")?.workspaces).toEqual([
		{
			workspaceId: "ws-merged",
			name: "merged",
			mergedIntoBase: true,
			link: "branch",
		},
	]);
	expect(byKey.get("261205-open")?.workspaces).toEqual([
		{
			workspaceId: "ws-ahead",
			name: "ahead",
			mergedIntoBase: false,
			link: "files",
		},
	]);
});

test("a workspace just made from dev, with no work of its own, is not in dev yet", async () => {
	const { repo, git } = await fixture.repoWithDev({
		"plans/261206-fresh/plan.md": planFile("Fresh plan").replace(
			"status: in-progress",
			"status: pending\nbranch: feature-fresh",
		),
		"plans/261206-fresh/phase-01-a.md": phaseFile(1, "pending"),
	});
	const fresh = await fixture.tempDir();
	await git("worktree", "add", "-b", "feature-fresh", join(fresh, "wt"));
	const db = database(repo);
	db.insert(workspaces)
		.values({
			id: "ws-fresh",
			projectId: "p-1",
			worktreePath: join(fresh, "wt"),
			branch: "feature-fresh",
			name: "fresh",
		})
		.run();

	const result = await listPlanProgress({ db }, "p-1");

	const plan = result.plans.find((item) => item.key === "261206-fresh");
	expect(plan?.workspaces).toEqual([
		{
			workspaceId: "ws-fresh",
			name: "fresh",
			mergedIntoBase: false,
			link: "branch",
		},
	]);
	expect(plan?.location?.where).toBe("unknown");
});

test("a plan whose own branch is in dev but whose work is on a workspace branch lives on that branch", async () => {
	const { repo, git } = await fixture.repoWithDev({
		"plans/261206-split/plan.md": planFile("Split plan").replace(
			"status: in-progress",
			"status: pending\nbranch: plan-branch",
		),
		"plans/261206-split/phase-01-a.md": phaseFile(1, "pending"),
	});
	await git("push", "origin", "dev:plan-branch");
	const work = await fixture.tempDir();
	const wt = join(work, "wt");
	await git("worktree", "add", "-b", "work-branch", wt);
	await fixture.write(wt, {
		"plans/261206-split/phase-01-a.md": phaseFile(1, "in_progress"),
	});
	await runGit(wt, ["commit", "-am", "start"]);
	await runGit(wt, ["push", "origin", "work-branch"]);
	await git("fetch", "origin");
	const db = database(repo);
	db.insert(workspaces)
		.values({
			id: "ws-work",
			projectId: "p-1",
			worktreePath: wt,
			branch: "work-branch",
			name: "work",
		})
		.run();

	const result = await listPlanProgress({ db }, "p-1");

	const plan = result.plans.find((item) => item.key === "261206-split");
	expect(plan?.location?.where).toBe("branch");
	expect(plan?.location?.branch).toContain("work-branch");
});
