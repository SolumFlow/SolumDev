import { and, desc, eq } from "drizzle-orm";
import type { HostDb } from "../../../db";
import { projects, pullRequests, workspaces } from "../../../db/schema";
import type { HostServiceContext } from "../../../types";

export interface BranchPullRequest {
	number: number;
	title: string;
	url: string;
	state: string;
}

export interface BranchWorkspace {
	id: string;
	name: string;
}

export interface BranchLink {
	pullRequest: BranchPullRequest | null;
	workspace: BranchWorkspace | null;
}

const GITHUB_CACHE_MS = 5 * 60_000;

/** A branch name as git and the queue may spell it: with or without `refs/heads/`. */
function bareBranch(branch: string): string {
	return branch.replace(/^refs\/heads\//, "");
}

/** The pull request and workspace of a branch the host already knows. */
export function findKnownBranchLink(
	db: HostDb,
	projectId: string,
	branch: string,
): BranchLink {
	const name = bareBranch(branch);
	const workspace =
		db
			.select({
				id: workspaces.id,
				name: workspaces.name,
				pullRequestId: workspaces.pullRequestId,
			})
			.from(workspaces)
			.where(
				and(eq(workspaces.projectId, projectId), eq(workspaces.branch, name)),
			)
			.get() ?? null;
	const row =
		db
			.select({
				number: pullRequests.prNumber,
				title: pullRequests.title,
				url: pullRequests.url,
				state: pullRequests.state,
			})
			.from(pullRequests)
			.where(
				and(
					eq(pullRequests.projectId, projectId),
					eq(pullRequests.headBranch, name),
				),
			)
			.orderBy(desc(pullRequests.prNumber))
			.get() ?? null;
	return {
		pullRequest: row,
		workspace: workspace ? { id: workspace.id, name: workspace.name } : null,
	};
}

type GithubLookup = (
	owner: string,
	repo: string,
	branch: string,
) => Promise<BranchPullRequest | null>;

export function githubLookup(
	ctx: Pick<HostServiceContext, "github">,
): GithubLookup {
	return async (owner, repo, branch) => {
		const octokit = await ctx.github();
		const { data } = await octokit.pulls.list({
			owner,
			repo,
			head: `${owner}:${branch}`,
			state: "all",
			per_page: 1,
		});
		const pr = data[0];
		return pr
			? {
					number: pr.number,
					title: pr.title,
					url: pr.html_url,
					state: pr.state,
				}
			: null;
	};
}

/**
 * Finds the pull request of each branch: first what the host already knows,
 * then GitHub, whose answer (also "none") is kept for five minutes.
 */
export function createBranchLinker(now: () => number = Date.now) {
	const cache = new Map<string, { at: number; pr: BranchPullRequest | null }>();
	return async function linkBranches(args: {
		db: HostDb;
		projectId: string;
		branches: readonly string[];
		lookup: GithubLookup | null;
	}): Promise<Record<string, BranchLink>> {
		const project = args.db
			.select({ owner: projects.repoOwner, name: projects.repoName })
			.from(projects)
			.where(eq(projects.id, args.projectId))
			.get();
		const owner = project?.owner;
		const repo = project?.name;
		const lookup = args.lookup;
		const linkOne = async (branch: string): Promise<BranchLink> => {
			const known = findKnownBranchLink(args.db, args.projectId, branch);
			if (known.pullRequest || !lookup || !owner || !repo) return known;
			const key = `${args.projectId}:${bareBranch(branch)}`;
			const cached = cache.get(key);
			if (cached && now() - cached.at < GITHUB_CACHE_MS) {
				return { ...known, pullRequest: cached.pr };
			}
			try {
				const pr = await lookup(owner, repo, bareBranch(branch));
				cache.set(key, { at: now(), pr });
				return { ...known, pullRequest: pr };
			} catch {
				return known;
			}
		};
		const branches = [...new Set(args.branches)];
		const found = await Promise.all(branches.map(linkOne));
		const links: Record<string, BranchLink> = {};
		branches.forEach((branch, index) => {
			links[branch] = found[index] as BranchLink;
		});
		return links;
	};
}
