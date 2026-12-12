import {
	type CheckQueueSnapshot,
	checkQueueSnapshotSchema,
} from "./check-queue-schema";
import type { QueueCommandResult } from "./run-queue-command";

export const HISTORY_MS = 15 * 60_000;
export const UNREACHABLE_WARNING_MS = 10 * 60_000;
export const LOW_DISK_FRACTION = 0.1;

export interface MetricPoint {
	at: number;
	cpuPercent: number;
	memoryPercent: number;
	diskFreeBytes: number;
}

export type CheckQueueWarning =
	| { kind: "unreachable"; computerId: string; name: string; since: number }
	| {
			kind: "low-disk";
			computerId: string;
			name: string;
			freeBytes: number;
			totalBytes: number;
	  }
	| { kind: "dev-red"; commit: string | null; since: string | null };

export interface CheckQueueReading {
	/** The last snapshot that read well; kept while later reads fail. */
	snapshot: CheckQueueSnapshot | null;
	readAt: number | null;
	/** Why the last read failed, or null when it read well. */
	error: string | null;
	history: Record<string, MetricPoint[]>;
}

function failure(result: QueueCommandResult): string {
	if (result.timedOut) return "The read command took too long";
	if (result.tooLarge) return "The read command printed too much";
	return (
		result.stderr || `The read command stopped with code ${result.exitCode}`
	);
}

/** One project's queue: reads on demand, at most once per `maxAgeMs`, and remembers the last quarter hour. */
export class CheckQueueReader {
	private snapshot: CheckQueueSnapshot | null = null;
	private readAt: number | null = null;
	private attemptAt: number | null = null;
	private error: string | null = null;
	private history = new Map<string, MetricPoint[]>();
	private unreachableSince = new Map<string, number>();
	private inflight: Promise<void> | null = null;

	constructor(
		private readonly runRead: () => Promise<QueueCommandResult>,
		private readonly now: () => number = Date.now,
	) {}

	async read(maxAgeMs: number): Promise<CheckQueueReading> {
		const fresh =
			this.attemptAt !== null && this.now() - this.attemptAt < maxAgeMs;
		if (!fresh) {
			this.inflight ??= this.refresh().finally(() => {
				this.inflight = null;
			});
		}
		if (this.inflight) await this.inflight;
		return this.view();
	}

	warnings(): CheckQueueWarning[] {
		const warnings: CheckQueueWarning[] = [];
		const now = this.now();
		for (const computer of this.snapshot?.computers ?? []) {
			const since = this.unreachableSince.get(computer.id);
			if (since !== undefined && now - since >= UNREACHABLE_WARNING_MS) {
				warnings.push({
					kind: "unreachable",
					computerId: computer.id,
					name: computer.name,
					since,
				});
			}
			const metrics = computer.reachable ? computer.metrics : null;
			if (
				metrics &&
				metrics.diskTotalBytes > 0 &&
				metrics.diskFreeBytes / metrics.diskTotalBytes < LOW_DISK_FRACTION
			) {
				warnings.push({
					kind: "low-disk",
					computerId: computer.id,
					name: computer.name,
					freeBytes: metrics.diskFreeBytes,
					totalBytes: metrics.diskTotalBytes,
				});
			}
		}
		const dev = this.snapshot?.dev;
		if (dev?.state === "red") {
			warnings.push({ kind: "dev-red", commit: dev.commit, since: dev.since });
		}
		return warnings;
	}

	private view(): CheckQueueReading {
		return {
			snapshot: this.snapshot,
			readAt: this.readAt,
			error: this.error,
			history: Object.fromEntries(
				[...this.history].map(([id, points]) => [id, [...points]]),
			),
		};
	}

	private async refresh(): Promise<void> {
		this.attemptAt = this.now();
		let result: QueueCommandResult;
		try {
			result = await this.runRead();
		} catch (error) {
			this.error = error instanceof Error ? error.message : String(error);
			return;
		}
		if (result.exitCode !== 0 || result.timedOut || result.tooLarge) {
			this.error = failure(result);
			return;
		}
		let json: unknown;
		try {
			json = JSON.parse(result.stdout);
		} catch {
			this.error = "The read command printed no JSON";
			return;
		}
		const parsed = checkQueueSnapshotSchema.safeParse(json);
		if (!parsed.success) {
			const issue = parsed.error.issues[0];
			this.error = `The read command printed an unknown shape (${issue?.path.join(".") ?? ""}: ${issue?.message ?? ""})`;
			return;
		}
		this.error = null;
		this.snapshot = parsed.data;
		this.readAt = this.now();
		this.remember(parsed.data);
	}

	private remember(snapshot: CheckQueueSnapshot): void {
		const now = this.now();
		const seen = new Set<string>();
		for (const computer of snapshot.computers) {
			seen.add(computer.id);
			if (computer.reachable) this.unreachableSince.delete(computer.id);
			else if (!this.unreachableSince.has(computer.id))
				this.unreachableSince.set(computer.id, now);
			const points = (this.history.get(computer.id) ?? []).filter(
				(point) => now - point.at <= HISTORY_MS,
			);
			const metrics = computer.reachable ? computer.metrics : null;
			const at = Date.parse(computer.measuredAt);
			if (metrics && Number.isFinite(at) && at > (points.at(-1)?.at ?? 0)) {
				points.push({
					at,
					cpuPercent: metrics.cpuPercent,
					memoryPercent: metrics.memoryPercent,
					diskFreeBytes: metrics.diskFreeBytes,
				});
			}
			this.history.set(computer.id, points);
		}
		for (const id of [...this.history.keys()]) {
			if (!seen.has(id)) this.history.delete(id);
		}
		for (const id of [...this.unreachableSince.keys()]) {
			if (!seen.has(id)) this.unreachableSince.delete(id);
		}
	}
}
