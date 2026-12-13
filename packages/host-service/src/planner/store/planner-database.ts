export type SqlValue = string | number | bigint | null;
export type Row = Record<string, SqlValue>;

export interface PlannerStatement {
	run(...params: SqlValue[]): { changes: number };
	get(...params: SqlValue[]): Row | undefined;
	all(...params: SqlValue[]): Row[];
}

/** The slice of a synchronous SQLite driver the planner uses, so the same code runs on better-sqlite3 and bun:sqlite. */
export interface PlannerDatabase {
	readonly driver: "better-sqlite3" | "bun:sqlite";
	readonly path: string;
	exec(sql: string): void;
	prepare(sql: string): PlannerStatement;
	close(): void;
}

export const HOST_BUSY_TIMEOUT_MS = 200;
export const MIGRATION_BUSY_TIMEOUT_MS = 5_000;

export function isBusyError(error: unknown): boolean {
	const text = `${(error as { code?: string })?.code ?? ""} ${(error as Error)?.message ?? ""}`;
	return /SQLITE_BUSY|database is locked/i.test(text);
}

/** Runs `fn` in `BEGIN IMMEDIATE`, so the write lock is taken before anything is read. */
export function immediate<T>(db: PlannerDatabase, fn: () => T): T {
	db.exec("BEGIN IMMEDIATE");
	try {
		const result = fn();
		db.exec("COMMIT");
		return result;
	} catch (error) {
		try {
			db.exec("ROLLBACK");
		} catch {}
		throw error;
	}
}

export function jsonOrNull<T>(value: SqlValue | undefined): T | null {
	if (typeof value !== "string") return null;
	try {
		return JSON.parse(value) as T;
	} catch {
		return null;
	}
}

export const num = (value: SqlValue | undefined): number | null =>
	value === null || value === undefined ? null : Number(value);
export const str = (value: SqlValue | undefined): string | null =>
	value === null || value === undefined ? null : String(value);
