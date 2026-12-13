import { chmod, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import Database from "better-sqlite3";
import type {
	PlannerDatabase,
	PlannerStatement,
	SqlValue,
} from "./planner-database";
import { HOST_BUSY_TIMEOUT_MS } from "./planner-database";

/** The host-service's driver (Electron as Node); Bun cannot load it. */
export async function openNodePlannerDatabase(
	path: string,
	options: { readonly?: boolean } = {},
): Promise<PlannerDatabase> {
	if (!options.readonly && path !== ":memory:") {
		await mkdir(dirname(path), { recursive: true, mode: 0o700 });
		await chmod(dirname(path), 0o700);
	}
	const sqlite = new Database(path, { readonly: options.readonly ?? false });
	if (!options.readonly) {
		sqlite.pragma("journal_mode = WAL");
		if (path !== ":memory:") await chmod(path, 0o600);
	}
	sqlite.pragma(`busy_timeout = ${HOST_BUSY_TIMEOUT_MS}`);
	return {
		driver: "better-sqlite3",
		path,
		exec: (sql) => {
			sqlite.exec(sql);
		},
		prepare: (sql): PlannerStatement => {
			const statement = sqlite.prepare(sql);
			const returnsRows = statement.reader;
			return {
				run: (...params: SqlValue[]) => ({
					changes: statement.run(...params).changes,
				}),
				get: (...params: SqlValue[]) =>
					returnsRows
						? (statement.get(...params) as Record<string, SqlValue> | undefined)
						: undefined,
				all: (...params: SqlValue[]) =>
					returnsRows
						? (statement.all(...params) as Record<string, SqlValue>[])
						: [],
			};
		},
		close: () => sqlite.close(),
	};
}
