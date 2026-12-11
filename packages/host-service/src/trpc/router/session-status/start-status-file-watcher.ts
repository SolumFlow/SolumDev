import { and, inArray, isNull } from "drizzle-orm";
import type { HostDb } from "../../../db";
import { workspaces } from "../../../db/schema";
import type { EventBus } from "../../../events";
import { GitDirectoryWatcher } from "../../../events/git-directory-watcher.ts";
import { forgetPlanProgress } from "../plan-progress/plan-progress";
import { resolveGitDir } from "./read-status-files";
import { StatusFileWatcher } from "./watch-status-files";

/** Tells the app when a session writes its status or a plan file changes. */
export function startStatusFileWatcher(
	db: HostDb,
	eventBus: EventBus,
): { watcher: StatusFileWatcher; stop: () => void } {
	const directories = new GitDirectoryWatcher();
	const watcher = new StatusFileWatcher({
		listWorkspaces: (projectIds) =>
			db
				.select({
					workspaceId: workspaces.id,
					projectId: workspaces.projectId,
					worktreePath: workspaces.worktreePath,
				})
				.from(workspaces)
				.where(
					and(
						inArray(workspaces.projectId, projectIds),
						isNull(workspaces.archivedAt),
					),
				)
				.all()
				.flatMap(({ projectId, ...rest }) =>
					projectId ? [{ ...rest, projectId }] : [],
				),
		resolveGitDir,
		watch: (path, onChange, onError) =>
			directories.watch(path, onChange, onError),
		onChange: ({ projectId, session, plans }) => {
			const occurredAt = Date.now();
			if (session)
				eventBus.broadcastSessionStatusChanged({ projectId, occurredAt });
			if (plans) {
				forgetPlanProgress(projectId);
				eventBus.broadcastPlanProgressChanged({ projectId, occurredAt });
			}
		},
	});
	watcher.start();
	return {
		watcher,
		stop: () => {
			watcher.close();
			directories.close();
		},
	};
}
