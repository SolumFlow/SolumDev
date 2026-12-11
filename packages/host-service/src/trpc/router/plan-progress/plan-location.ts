import { runGit } from "./run-git";

export type PlanWhere = "branch" | "dev" | "main" | "unknown";

export interface PlanLocation {
	where: PlanWhere;
	/** The branch the plan names, or the one its workspace uses. */
	branch: string | null;
	checkedAt: number;
}

/** What git knows about the integration branches, read once per pair of tips. */
export interface LocationRefs {
	/** The integration branch, for example `origin/dev`; null when the repo only has main. */
	dev: string | null;
	main: string | null;
	/** Remote branches, without `origin/`. */
	remoteBranches: Set<string>;
	inDev: Set<string>;
	inMain: Set<string>;
	/** Merge commits on dev by the branch they brought in, newest first. */
	devMerges: Map<string, string>;
	/** Every merge commit main can reach. */
	mainMerges: Set<string>;
}

const REMOTE = "origin/";

function shortBranch(ref: string): string {
	return ref.startsWith(REMOTE) ? ref.slice(REMOTE.length) : ref;
}

/**
 * The branch a merge commit brought in. Pull requests name `owner/branch`;
 * a merge of the integration branch back into a feature branch names nothing.
 */
export function mergedBranchOf(subject: string): string | null {
	const pull = /^Merge pull request #\d+ from [^/\s]+\/(\S+)/.exec(subject);
	if (pull?.[1]) return pull[1];
	const branch = /^Merge branch '([^']+)'/.exec(subject);
	if (branch?.[1]) return branch[1];
	return null;
}

function sameBranch(a: string, b: string): boolean {
	return a === b || a.endsWith(`/${b}`) || b.endsWith(`/${a}`);
}

async function exists(repoPath: string, ref: string): Promise<boolean> {
	return runGit(repoPath, [
		"rev-parse",
		"--verify",
		"--quiet",
		`refs/remotes/${ref}`,
	]).then(
		() => true,
		() => false,
	);
}

async function lines(repoPath: string, args: string[]): Promise<string[]> {
	return (await runGit(repoPath, args))
		.toString("utf8")
		.split("\n")
		.filter(Boolean);
}

async function mergedInto(repoPath: string, ref: string): Promise<Set<string>> {
	return new Set(
		(
			await lines(repoPath, [
				"for-each-ref",
				`--merged=${ref}`,
				"--format=%(refname:short)",
				"refs/remotes/origin",
			])
		).map(shortBranch),
	);
}

const refsCache = new Map<string, LocationRefs>();
const MAX_CACHED_REFS = 10;

/** Reads the branches and merges once per tip of dev and main; later calls reuse them. */
export async function readLocationRefs(
	repoPath: string,
	plansRef: string | null,
): Promise<LocationRefs | null> {
	let main: string | null = null;
	for (const name of ["origin/main", "origin/master"]) {
		if (await exists(repoPath, name)) {
			main = name;
			break;
		}
	}
	const dev = plansRef && plansRef !== main ? plansRef : null;
	if (!dev && !main) return null;
	const tips = await lines(repoPath, [
		"rev-parse",
		...[dev, main].filter((ref): ref is string => ref !== null),
	]);
	const key = `${repoPath}\0${dev}\0${main}\0${tips.join(",")}`;
	const cached = refsCache.get(key);
	if (cached) return cached;

	const remoteBranches = new Set(
		(
			await lines(repoPath, [
				"for-each-ref",
				"--format=%(refname:short)",
				"refs/remotes/origin",
			])
		).map(shortBranch),
	);
	const devMerges = new Map<string, string>();
	if (dev) {
		for (const line of await lines(repoPath, [
			"log",
			"--merges",
			"--format=%H%x00%s",
			dev,
		])) {
			const [hash, subject] = line.split("\0");
			const branch = subject ? mergedBranchOf(subject) : null;
			if (hash && branch && !devMerges.has(branch)) devMerges.set(branch, hash);
		}
	}
	const refs: LocationRefs = {
		dev,
		main,
		remoteBranches,
		inDev: dev ? await mergedInto(repoPath, dev) : new Set(),
		inMain: main ? await mergedInto(repoPath, main) : new Set(),
		devMerges,
		mainMerges: main
			? new Set(await lines(repoPath, ["log", "--merges", "--format=%H", main]))
			: new Set(),
	};
	refsCache.set(key, refs);
	while (refsCache.size > MAX_CACHED_REFS) {
		const oldest = refsCache.keys().next().value;
		if (oldest === undefined) break;
		refsCache.delete(oldest);
	}
	return refs;
}

function findBranch(set: Iterable<string>, wanted: string): string | null {
	for (const branch of set) if (sameBranch(branch, wanted)) return branch;
	return null;
}

/**
 * Where a plan's work is: still on its own branch, in dev, or in main.
 * A branch that is gone is found by the merge commit that brought it into dev.
 */
export function locatePlan(
	refs: LocationRefs | null,
	branches: string[],
	workspaceInBase: boolean,
	now: number,
): PlanLocation {
	const wanted = branches[0] ?? null;
	const located = (where: PlanWhere, branch = wanted): PlanLocation => ({
		where,
		branch,
		checkedAt: now,
	});
	const devName = refs?.dev ? shortBranch(refs.dev) : null;
	const mainName = refs?.main ? shortBranch(refs.main) : null;
	if (refs) {
		for (const candidate of branches) {
			if (candidate === mainName) return located("main", candidate);
			if (candidate === devName) return located("dev", candidate);
			const remote = findBranch(refs.remoteBranches, candidate);
			if (!remote) continue;
			if (refs.inMain.has(remote)) return located("main", remote);
			if (refs.inDev.has(remote)) return located("dev", remote);
			return located("branch", remote);
		}
		for (const candidate of branches) {
			const merged = findBranch(refs.devMerges.keys(), candidate);
			const hash = merged ? refs.devMerges.get(merged) : undefined;
			if (!merged || !hash) continue;
			return located(refs.mainMerges.has(hash) ? "main" : "dev", merged);
		}
	}
	if (workspaceInBase) return located(refs?.dev || !refs ? "dev" : "main");
	return located("unknown");
}
