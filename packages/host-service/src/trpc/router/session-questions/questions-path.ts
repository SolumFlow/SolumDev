import { TRPCError } from "@trpc/server";
import type { HostServiceContext } from "../../../types";
import { resolveGitDir } from "../session-status/read-status-files";
import { questionsFilePath } from "./questions-file";

export async function questionsPathFor(
	ctx: Pick<HostServiceContext, "runtime">,
	workspaceId: string,
): Promise<string> {
	let root: string;
	try {
		root = ctx.runtime.filesystem.resolveWorkspaceRoot(workspaceId);
	} catch {
		throw new TRPCError({
			code: "NOT_FOUND",
			message: `Workspace not found: ${workspaceId}`,
		});
	}
	const gitDir = await resolveGitDir(root);
	if (!gitDir) {
		throw new TRPCError({
			code: "NOT_FOUND",
			message: `The workspace has no git directory: ${root}`,
		});
	}
	return questionsFilePath(gitDir);
}
