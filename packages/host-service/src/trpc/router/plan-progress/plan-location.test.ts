import { afterEach, expect, test } from "bun:test";
import { locatePlan, mergedBranchOf, readLocationRefs } from "./plan-location";
import { planRepoFixture } from "./plan-repo-fixture";

const fixture = planRepoFixture();
afterEach(() => fixture.cleanup());

const NOW = 1_000;

async function repoWithBranches() {
	const { repo, git } = await fixture.repoWithDev({});
	await git("push", "origin", "dev:main");
	const work = async (branch: string) => {
		await git("checkout", "-q", "-b", branch, "dev");
		await fixture.write(repo, { [`${branch}.txt`]: `${branch}\n` });
		await git("add", ".");
		await git("commit", "-q", "-m", `work on ${branch}`);
	};
	const intoDev = async (branch: string, message: string) => {
		await git("checkout", "-q", "dev");
		await git("merge", "-q", "--no-ff", "-m", message, branch);
		await git("push", "-q", "origin", "dev");
	};

	await work("ascensie/feature-main");
	await git("push", "-q", "origin", "ascensie/feature-main");
	await intoDev(
		"ascensie/feature-main",
		"Merge branch 'ascensie/feature-main' into dev",
	);
	await git("push", "-q", "origin", "dev:main");

	await work("ascensie/feature-dev");
	await git("push", "-q", "origin", "ascensie/feature-dev");
	await intoDev(
		"ascensie/feature-dev",
		"Merge pull request #6 from SolumFlow/ascensie/feature-dev",
	);

	await work("ascensie/feature-gone");
	await intoDev(
		"ascensie/feature-gone",
		"Merge pull request #7 from SolumFlow/ascensie/feature-gone",
	);
	await git("branch", "-q", "-D", "ascensie/feature-gone");

	await work("ascensie/feature-open");
	await git("push", "-q", "origin", "ascensie/feature-open");
	await git("checkout", "-q", "dev");
	return repo;
}

test("a plan's branch is found on its own branch, in dev or in main", async () => {
	const repo = await repoWithBranches();
	const refs = await readLocationRefs(repo, "origin/dev");
	const where = (branch: string) =>
		locatePlan(refs, [branch], false, NOW).where;

	expect(where("ascensie/feature-open")).toBe("branch");
	expect(where("ascensie/feature-dev")).toBe("dev");
	expect(where("feature-main")).toBe("main");
	expect(locatePlan(refs, ["feature-gone"], false, NOW)).toEqual({
		where: "dev",
		branch: "ascensie/feature-gone",
		checkedAt: NOW,
	});
	expect(where("ascensie/never-made")).toBe("unknown");
});

test("without a branch, a workspace that is in dev puts the plan in dev", () => {
	expect(locatePlan(null, [], true, NOW).where).toBe("dev");
	expect(locatePlan(null, [], false, NOW).where).toBe("unknown");
});

test("only merges that bring a branch in name it", () => {
	expect(
		mergedBranchOf(
			"Merge pull request #527 from SolumFlow/ascensie/sol-3321-x",
		),
	).toBe("ascensie/sol-3321-x");
	expect(
		mergedBranchOf("Merge branch 'ascensie/sol-1342-events' into dev"),
	).toBe("ascensie/sol-1342-events");
	expect(
		mergedBranchOf(
			"Merge remote-tracking branch 'origin/dev' into ascensie/sol-1621-x",
		),
	).toBeNull();
});
