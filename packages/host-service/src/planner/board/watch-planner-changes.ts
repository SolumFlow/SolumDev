import type { PlannerDatabase } from "../store/planner-database";

export const DATA_VERSION_POLL_MS = 2_000;

/**
 * Another host's coordinator writes planner.db without telling this host. While an app
 * listens, this host compares SQLite's data_version every two seconds and reports a change.
 */
export function watchPlannerChanges(args: {
	db: () => PlannerDatabase | null;
	hasListeners: () => boolean;
	isHolder: () => boolean;
	onChange: () => void;
	intervalMs?: number;
}): () => void {
	let seen: number | null = null;
	const timer = setInterval(() => {
		const db = args.db();
		if (!db || !args.hasListeners() || args.isHolder()) {
			seen = null;
			return;
		}
		try {
			const version = Number(
				db.prepare("PRAGMA data_version").get()?.data_version ?? 0,
			);
			if (seen !== null && version !== seen) args.onChange();
			seen = version;
		} catch {
			seen = null;
		}
	}, args.intervalMs ?? DATA_VERSION_POLL_MS);
	timer.unref?.();
	return () => clearInterval(timer);
}
