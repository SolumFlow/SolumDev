import {
	type ParseSnapshotResult,
	parsePlanningSnapshot,
} from "../contract/parse-planning-snapshot";
import type { ProjectReader } from "./project-reader";

/** Reads the snapshots a simulation scenario holds; the scenario swaps them between rounds. */
export class FixtureProjectReader implements ProjectReader {
	private readonly snapshots = new Map<string, unknown>();
	private readonly restamped = new Set<string>();

	constructor(private readonly maxAgeMs?: number) {}

	/** `restamp`: the live demo measures its fixture at the moment it is read. */
	set(
		projectId: string,
		raw: unknown,
		options: { restamp?: boolean } = {},
	): void {
		this.snapshots.set(projectId, raw);
		if (options.restamp) this.restamped.add(projectId);
		else this.restamped.delete(projectId);
	}

	drop(projectId: string): void {
		this.snapshots.delete(projectId);
	}

	projectIds(): string[] {
		return [...this.snapshots.keys()];
	}

	async read(projectId: string, now: number): Promise<ParseSnapshotResult> {
		if (!this.snapshots.has(projectId)) {
			return {
				ok: false,
				problem: {
					code: "producer-missing",
					source: null,
					blocks: ["start", "resume", "reserve", "monitor"],
					measuredAt: null,
				},
			};
		}
		const raw = this.snapshots.get(projectId);
		const stamped =
			this.restamped.has(projectId) && raw && typeof raw === "object"
				? { ...raw, measuredAt: new Date(now).toISOString() }
				: raw;
		return parsePlanningSnapshot(stamped, {
			readAt: now,
			maxAgeMs: this.maxAgeMs,
		});
	}
}
