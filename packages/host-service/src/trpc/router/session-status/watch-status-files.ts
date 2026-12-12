import { join } from "node:path";

export interface WatchedWorkspace {
	workspaceId: string;
	projectId: string;
	worktreePath: string;
}

export type WatchDirectory = (
	path: string,
	onChange: (filename: string | null) => void,
	onError: () => void,
) => { close: () => void };

export interface StatusFileChange {
	projectId: string;
	session: boolean;
	plans: boolean;
}

interface StatusFileWatcherOptions {
	/** Live workspaces of these projects. */
	listWorkspaces: (projectIds: string[]) => WatchedWorkspace[];
	resolveGitDir: (worktreePath: string) => Promise<string | null>;
	watch: WatchDirectory;
	onChange: (change: StatusFileChange) => void;
	debounceMs?: number;
	/** A project nobody asked about for this long is no longer watched. */
	interestMs?: number;
	syncIntervalMs?: number;
	now?: () => number;
}

interface WorkspaceWatch {
	projectId: string;
	session: { close: () => void } | null;
	plans: { close: () => void } | null;
	/** A folder missing at an earlier sync: once it appears, the files in it are news. */
	missing: { session: boolean; plans: boolean };
}

const STATUS_FILE = /^(session(-[A-Za-z0-9-]+)?|checks)\.json/;

/**
 * Watches the status files and plan folders of every workspace of the
 * projects the app looks at, and reports one change per project after the
 * writes stop.
 */
export class StatusFileWatcher {
	private readonly interest = new Map<string, number>();
	private readonly watches = new Map<string, WorkspaceWatch>();
	private readonly pending = new Map<
		string,
		{ timer: ReturnType<typeof setTimeout>; session: boolean; plans: boolean }
	>();
	private syncTimer: ReturnType<typeof setInterval> | null = null;
	private syncing: Promise<void> | null = null;
	private closed = false;
	private readonly debounceMs: number;
	private readonly interestMs: number;
	private readonly now: () => number;

	constructor(private readonly options: StatusFileWatcherOptions) {
		this.debounceMs = options.debounceMs ?? 300;
		this.interestMs = options.interestMs ?? 5 * 60_000;
		this.now = options.now ?? Date.now;
	}

	start(): void {
		this.syncTimer = setInterval(
			() => void this.sync(),
			this.options.syncIntervalMs ?? 30_000,
		);
	}

	/** The app asked about this project: keep watching its workspaces. */
	touch(projectId: string): void {
		if (this.closed) return;
		const known = this.interest.has(projectId);
		this.interest.set(projectId, this.now());
		if (!known) void this.sync();
	}

	watchedCount(): number {
		let count = 0;
		for (const watch of this.watches.values()) {
			if (watch.session) count++;
			if (watch.plans) count++;
		}
		return count;
	}

	/** Follows the list of workspaces: new ones get watches, gone ones lose them. */
	sync(): Promise<void> {
		if (this.syncing) return this.syncing;
		this.syncing = this.syncOnce().finally(() => {
			this.syncing = null;
		});
		return this.syncing;
	}

	private async syncOnce(): Promise<void> {
		if (this.closed) return;
		const cutoff = this.now() - this.interestMs;
		for (const [projectId, at] of this.interest) {
			if (at < cutoff) this.interest.delete(projectId);
		}
		const projectIds = [...this.interest.keys()];
		const wanted =
			projectIds.length === 0 ? [] : this.options.listWorkspaces(projectIds);
		const wantedIds = new Set(wanted.map((workspace) => workspace.workspaceId));
		for (const id of [...this.watches.keys()]) {
			if (!wantedIds.has(id)) this.unwatch(id);
		}
		for (const workspace of wanted) {
			if (this.closed) return;
			await this.attach(workspace);
		}
	}

	private async attach(workspace: WatchedWorkspace): Promise<void> {
		const current = this.watches.get(workspace.workspaceId) ?? {
			projectId: workspace.projectId,
			session: null,
			plans: null,
			missing: { session: false, plans: false },
		};
		this.watches.set(workspace.workspaceId, current);
		if (!current.session) {
			const gitDir = await this.options.resolveGitDir(workspace.worktreePath);
			if (gitDir && this.watches.get(workspace.workspaceId) === current) {
				current.session = this.watchOrNull(
					join(gitDir, "paradev"),
					(filename) => {
						if (filename !== null && STATUS_FILE.test(filename)) {
							this.mark(workspace.projectId, "session");
						}
					},
					() => {
						current.session = null;
						current.missing.session = true;
					},
				);
				this.noteFound(current, "session");
			}
		}
		if (!current.plans) {
			current.plans = this.watchOrNull(
				join(workspace.worktreePath, "plans"),
				(filename) => {
					if (filename !== null) this.mark(workspace.projectId, "plans");
				},
				() => {
					current.plans = null;
					current.missing.plans = true;
				},
			);
			this.noteFound(current, "plans");
		}
	}

	/** The first status file of a workspace creates its folder: report it once the folder is watched. */
	private noteFound(watch: WorkspaceWatch, kind: "session" | "plans"): void {
		if (!watch[kind]) {
			watch.missing[kind] = true;
		} else if (watch.missing[kind]) {
			watch.missing[kind] = false;
			this.mark(watch.projectId, kind);
		}
	}

	/** A folder that does not exist yet is tried again on the next sync. */
	private watchOrNull(
		path: string,
		onChange: (filename: string | null) => void,
		onError: () => void,
	): { close: () => void } | null {
		let failed = false;
		let handle: { close: () => void } | null = null;
		try {
			handle = this.options.watch(path, onChange, () => {
				failed = true;
				handle?.close();
				onError();
			});
		} catch {
			return null;
		}
		return failed ? null : handle;
	}

	private unwatch(workspaceId: string): void {
		const watch = this.watches.get(workspaceId);
		this.watches.delete(workspaceId);
		watch?.session?.close();
		watch?.plans?.close();
	}

	private mark(projectId: string, kind: "session" | "plans"): void {
		if (this.closed) return;
		const pending = this.pending.get(projectId);
		if (pending) clearTimeout(pending.timer);
		const next = {
			session: pending?.session ?? false,
			plans: pending?.plans ?? false,
			timer: setTimeout(() => this.flush(projectId), this.debounceMs),
		};
		next[kind] = true;
		this.pending.set(projectId, next);
	}

	private flush(projectId: string): void {
		const pending = this.pending.get(projectId);
		this.pending.delete(projectId);
		if (!pending || this.closed) return;
		this.options.onChange({
			projectId,
			session: pending.session,
			plans: pending.plans,
		});
	}

	close(): void {
		this.closed = true;
		if (this.syncTimer) clearInterval(this.syncTimer);
		for (const pending of this.pending.values()) clearTimeout(pending.timer);
		this.pending.clear();
		for (const id of [...this.watches.keys()]) this.unwatch(id);
		this.interest.clear();
	}
}
