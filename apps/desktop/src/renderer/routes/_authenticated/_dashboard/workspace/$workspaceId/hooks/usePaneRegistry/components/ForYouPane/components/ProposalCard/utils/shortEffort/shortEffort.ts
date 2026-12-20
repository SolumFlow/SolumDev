const MAX = 24;

/** The size word an effort starts with, such as "Small" of "Small. One rule changes."; null when it starts with a sentence. */
export function shortEffort(effort: string): string | null {
	const first = effort.split(/[.:;](?:\s|$)/, 1)[0]?.trim() ?? "";
	return first && first.length <= MAX ? first.toLocaleLowerCase() : null;
}
