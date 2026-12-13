/** Which row the user left open: none yet, none on purpose, or one row. */
export type OpenRowChoice =
	| { kind: "auto" }
	| { kind: "none" }
	| { kind: "row"; id: string };

export const AUTO_OPEN: OpenRowChoice = { kind: "auto" };

/**
 * The row that stands open. A single thing opens by itself; with more, all
 * stay closed until one is chosen. When the chosen row is gone, because it
 * was answered, the first one that waits takes its place.
 */
export function openRowId(
	choice: OpenRowChoice,
	now: ReadonlyArray<string>,
	later: ReadonlyArray<string>,
): string | null {
	if (choice.kind === "none") return null;
	if (choice.kind === "auto") return now.length === 1 ? (now[0] ?? null) : null;
	if (now.includes(choice.id) || later.includes(choice.id)) return choice.id;
	return now[0] ?? null;
}

/** The rows in view: the first `limit`, or all when asked or when the open row is further down. */
export function rowsInView<T extends { id: string }>(
	rows: ReadonlyArray<T>,
	openId: string | null,
	showAll: boolean,
	limit: number,
): ReadonlyArray<T> {
	if (showAll || rows.length <= limit) return rows;
	const openIndex = rows.findIndex((row) => row.id === openId);
	return openIndex >= limit ? rows : rows.slice(0, limit);
}
