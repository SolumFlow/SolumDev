import type { ParseSnapshotResult } from "../contract/parse-planning-snapshot";

/** Turns one project's own sources into a parsed snapshot; the planner knows nothing else of a project. */
export interface ProjectReader {
	read(projectId: string, now: number): Promise<ParseSnapshotResult>;
}
