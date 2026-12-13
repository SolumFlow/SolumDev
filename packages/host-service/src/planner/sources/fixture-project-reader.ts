import {
	type ParseSnapshotResult,
	parsePlanningSnapshot,
} from "../contract/parse-planning-snapshot";
import type { ProjectReader } from "./project-reader";

/** Reads the snapshots a simulation scenario holds; the scenario swaps them between rounds. */
export class FixtureProjectReader implements ProjectReader {
	private readonly snapshots = new Map<string, unknown>();

	constructor(private readonly maxAgeMs?: number) {}

	set(projectId: string, raw: unknown): void {
		this.snapshots.set(projectId, raw);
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
		return parsePlanningSnapshot(this.snapshots.get(projectId), {
			readAt: now,
			maxAgeMs: this.maxAgeMs,
		});
	}
}
