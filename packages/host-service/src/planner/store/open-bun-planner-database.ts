import { Database } from "bun:sqlite";
import { chmod, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import type {
	PlannerDatabase,
	PlannerStatement,
	SqlValue,
} from "./planner-database";
import { HOST_BUSY_TIMEOUT_MS } from "./planner-database";

/** For Bun tests and the simulation command; the host itself runs on better-sqlite3. */
export async function openBunPlannerDatabase(
	path: string,
	options: { readonly?: boolean } = {},
): Promise<PlannerDatabase> {
	if (!options.readonly && path !== ":memory:") {
		await mkdir(dirname(path), { recursive: true, mode: 0o700 });
		await chmod(dirname(path), 0o700);
	}
	const sqlite = options.readonly
		? new Database(path, { readonly: true })
		: new Database(path, { create: true });
	if (!options.readonly) {
		sqlite.exec("PRAGMA journal_mode = WAL");
		if (path !== ":memory:") await chmod(path, 0o600);
	}
	sqlite.exec(`PRAGMA busy_timeout = ${HOST_BUSY_TIMEOUT_MS}`);
	return {
		driver: "bun:sqlite",
		path,
		exec: (sql) => sqlite.exec(sql),
		prepare: (sql): PlannerStatement => {
			const statement = sqlite.prepare(sql);
			return {
				run: (...params: SqlValue[]) => ({
					changes: statement.run(...params).changes,
				}),
				get: (...params: SqlValue[]) =>
					(statement.get(...params) as Record<string, SqlValue> | null) ??
					undefined,
				all: (...params: SqlValue[]) =>
					statement.all(...params) as Record<string, SqlValue>[],
			};
		},
		close: () => sqlite.close(),
	};
}
