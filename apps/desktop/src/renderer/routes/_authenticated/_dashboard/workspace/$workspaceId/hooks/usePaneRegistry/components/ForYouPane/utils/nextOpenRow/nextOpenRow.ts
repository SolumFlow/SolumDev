/**
 * The row that stands open after the list changed. The open row stays open;
 * when it is gone, because it was answered, the one that was under it opens.
 * A list the user closed on purpose stays closed.
 */
export function nextOpenRow(
	before: ReadonlyArray<string>,
	openId: string | null,
	after: ReadonlyArray<string>,
): string | null {
	if (openId !== null && after.includes(openId)) return openId;
	if (before.length === 0) return after[0] ?? null;
	if (openId === null) return null;
	const below = before.slice(before.indexOf(openId) + 1);
	return below.find((id) => after.includes(id)) ?? after[0] ?? null;
}
