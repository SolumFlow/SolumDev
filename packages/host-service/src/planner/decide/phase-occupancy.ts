import type { Reason, ReasonParams } from "./decision-reasons";
import { reason } from "./decision-reasons";

/** Work that holds files in a project: a running phase, a waiting PR, a reservation or a proposal of this round. */
export interface Occupant {
	key: string;
	planId: string | null;
	phaseId: string | null;
	pr: number | null;
	/** Null or empty: unknown, which overlaps everything. */
	files: string[] | null;
}

const whoParams = (occupant: Occupant | undefined): ReasonParams => ({
	plan: occupant?.planId ?? null,
	phase: occupant?.phaseId ?? null,
	pr: occupant?.pr ?? null,
});

export class ProjectOccupancy {
	private readonly byProject = new Map<string, Occupant[]>();

	add(projectId: string, occupant: Occupant): void {
		const list = this.byProject.get(projectId) ?? [];
		const known = list.find((item) => item.key === occupant.key);
		if (known) {
			if (known.files && occupant.files) {
				known.files = [...new Set([...known.files, ...occupant.files])];
			} else known.files = null;
		} else list.push({ ...occupant });
		this.byProject.set(projectId, list);
	}

	/**
	 * Null when the phase may run beside everything else in the project. A missing or empty
	 * file list proves nothing, so it never runs beside other work, unless `unknownOverlaps`
	 * is false: then only two known lists that share a file collide.
	 */
	conflict(
		projectId: string,
		key: string,
		files: string[] | null | undefined,
		{ unknownOverlaps = true }: { unknownOverlaps?: boolean } = {},
	): Reason | null {
		const others = (this.byProject.get(projectId) ?? []).filter(
			(item) => item.key !== key,
		);
		if (others.length === 0) return null;
		if (!files || files.length === 0) {
			return unknownOverlaps
				? reason("files-unknown", { file: null, ...whoParams(others[0]) })
				: null;
		}
		const mine = new Set(files);
		for (const other of others) {
			if (!other.files || other.files.length === 0) {
				if (!unknownOverlaps) continue;
				return reason("files-unknown", { file: null, ...whoParams(other) });
			}
			const shared = other.files.find((file) => mine.has(file));
			if (shared !== undefined) {
				return reason("file-overlap", { file: shared, ...whoParams(other) });
			}
		}
		return null;
	}
}
