import { runGit } from "../../trpc/router/plan-progress/run-git";
import {
	type FolderRefusal,
	importsStayInFolder,
	readFolderContent,
	readPinnedFolder,
} from "./pinned-producer-folder";
import {
	type ProducerCommand,
	readTrustedProducer,
	type TrustedProducer,
	writeTrustedProducer,
} from "./trusted-producers";

export interface TrustProposal {
	projectId: string;
	path: string;
	args: string[];
	commit: string;
	committedAt: string;
	subject: string;
	dir: string;
	tree: string;
	files: { path: string; size: number }[];
	/** What the planner runs now; null when the project has no trusted version. */
	current: TrustedProducer | null;
	/** `git diff --name-status` between the trusted folder and this one. */
	changed: string[] | null;
}

export type TrustRefusal =
	| FolderRefusal
	| "unknown-project"
	| "unknown-commit"
	| "already-trusted";

const text = async (repoPath: string, args: string[]) =>
	(await runGit(repoPath, args)).toString("utf8").trim();

/** What trusting `ref` would let the planner run. It writes nothing. */
export async function proposeTrust(args: {
	plannerDir: string;
	repoPath: string;
	projectId: string;
	commands: Record<string, ProducerCommand>;
	/** Defaults to the branch the command reads, or HEAD. */
	ref?: string;
}): Promise<TrustProposal | { refused: TrustRefusal }> {
	const command = args.commands[args.projectId];
	if (!command) return { refused: "unknown-project" };
	const ref =
		args.ref ??
		(command.checkoutBranch ? `refs/heads/${command.checkoutBranch}` : "HEAD");
	let commit: string;
	let committedAt: string;
	let subject: string;
	try {
		commit = await text(args.repoPath, [
			"rev-parse",
			"--verify",
			`${ref}^{commit}`,
		]);
		[committedAt = "", subject = ""] = (
			await text(args.repoPath, ["show", "-s", "--format=%cI%n%s", commit])
		).split("\n");
	} catch {
		return { refused: "unknown-commit" };
	}
	const folder = await readPinnedFolder(args.repoPath, commit, command.path);
	if ("refused" in folder) return folder;
	const content = await readFolderContent(args.repoPath, folder);
	if (!importsStayInFolder(content, folder.script)) {
		return { refused: "import-outside-folder" };
	}
	const current = await readTrustedProducer(args.plannerDir, args.projectId);
	if (current?.tree === folder.tree && current.path === command.path) {
		return { refused: "already-trusted" };
	}
	let changed: string[] | null = null;
	if (current) {
		try {
			changed = (
				await text(args.repoPath, [
					"diff",
					"--name-status",
					current.tree,
					folder.tree,
				])
			)
				.split("\n")
				.filter(Boolean);
		} catch {
			changed = null;
		}
	}
	return {
		projectId: args.projectId,
		path: command.path,
		args: command.args,
		commit,
		committedAt,
		subject,
		dir: folder.dir,
		tree: folder.tree,
		files: folder.files.map(({ path, size }) => ({ path, size })),
		current,
		changed,
	};
}

/** Only the owner's own trust command calls this, after the owner said yes. */
export async function acceptTrust(
	plannerDir: string,
	proposal: TrustProposal,
	now: Date,
): Promise<void> {
	await writeTrustedProducer(plannerDir, proposal.projectId, {
		commit: proposal.commit,
		path: proposal.path,
		tree: proposal.tree,
		trustedAt: now.toISOString(),
	});
}
