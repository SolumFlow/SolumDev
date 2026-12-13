import { immediate, num, type PlannerDatabase, str } from "./planner-database";

export const LEASE_TTL_MS = 5 * 60_000;
export const HEARTBEAT_INTERVAL_MS = 30_000;

export interface LeaseHolder {
	holder: string;
	pid: number;
	organizationId: string;
	mode: string;
}

export interface LeaseRow extends LeaseHolder {
	generation: number;
	heartbeatAt: number;
	expiresAt: number;
}

export class LeaseLostError extends Error {
	constructor(readonly generation: number) {
		super(`planner lease generation ${generation} is no longer held`);
	}
}

export function readLease(db: PlannerDatabase): LeaseRow | null {
	const row = db.prepare("SELECT * FROM lease WHERE id = 1").get();
	if (!row) return null;
	return {
		holder: str(row.holder) ?? "",
		pid: num(row.pid) ?? 0,
		organizationId: str(row.organization_id) ?? "",
		mode: str(row.mode) ?? "",
		generation: num(row.generation) ?? 0,
		heartbeatAt: num(row.heartbeat_at) ?? 0,
		expiresAt: num(row.expires_at) ?? 0,
	};
}

/**
 * Takes the lease when nobody holds it, it expired, or `holderIsGone` proves its holder no
 * longer runs; every takeover raises the generation. Returns the generation this holder now
 * has, or null while another holds it.
 */
export function acquireLease(
	db: PlannerDatabase,
	me: LeaseHolder,
	now: number,
	ttlMs = LEASE_TTL_MS,
	holderIsGone: (current: LeaseRow) => boolean = () => false,
): number | null {
	return immediate(db, () => {
		const current = readLease(db);
		if (!current) {
			db.prepare(
				"INSERT INTO lease (id, holder, pid, organization_id, mode, generation, heartbeat_at, expires_at) VALUES (1, ?, ?, ?, ?, 1, ?, ?)",
			).run(me.holder, me.pid, me.organizationId, me.mode, now, now + ttlMs);
			return 1;
		}
		if (current.holder === me.holder && current.expiresAt > now) {
			db.prepare(
				"UPDATE lease SET heartbeat_at = ?, expires_at = ?, mode = ? WHERE id = 1",
			).run(now, now + ttlMs, me.mode);
			return current.generation;
		}
		if (current.expiresAt > now && !holderIsGone(current)) return null;
		const generation = current.generation + 1;
		db.prepare(
			"UPDATE lease SET holder = ?, pid = ?, organization_id = ?, mode = ?, generation = ?, heartbeat_at = ?, expires_at = ? WHERE id = 1",
		).run(
			me.holder,
			me.pid,
			me.organizationId,
			me.mode,
			generation,
			now,
			now + ttlMs,
		);
		return generation;
	});
}

function touch(
	db: PlannerDatabase,
	holder: string,
	generation: number,
	now: number,
	ttlMs: number,
): boolean {
	return (
		db
			.prepare(
				"UPDATE lease SET heartbeat_at = ?, expires_at = ? WHERE id = 1 AND holder = ? AND generation = ? AND expires_at > ?",
			)
			.run(now, now + ttlMs, holder, generation, now).changes === 1
	);
}

/** The heartbeat on its own timer; false once the lease is gone. */
export function heartbeat(
	db: PlannerDatabase,
	holder: string,
	generation: number,
	now: number,
	ttlMs = LEASE_TTL_MS,
): boolean {
	return immediate(db, () => touch(db, holder, generation, now, ttlMs));
}

/** Every write of the holder: the transaction starts by proving it still holds this generation. */
export function withLease<T>(
	db: PlannerDatabase,
	holder: string,
	generation: number,
	now: number,
	fn: () => T,
	ttlMs = LEASE_TTL_MS,
): T {
	return immediate(db, () => {
		if (!touch(db, holder, generation, now, ttlMs)) {
			throw new LeaseLostError(generation);
		}
		return fn();
	});
}

export function releaseLease(
	db: PlannerDatabase,
	holder: string,
	generation: number,
): void {
	immediate(db, () => {
		db.prepare(
			"UPDATE lease SET expires_at = 0 WHERE id = 1 AND holder = ? AND generation = ?",
		).run(holder, generation);
	});
}
