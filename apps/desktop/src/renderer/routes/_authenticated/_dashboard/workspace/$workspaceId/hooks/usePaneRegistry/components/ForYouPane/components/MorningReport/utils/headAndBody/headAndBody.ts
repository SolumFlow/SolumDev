import { firstSentence } from "../firstSentence";

/** A line as it shows closed, and what opens under it; `body` is null when the head says it all. */
export function headAndBody(
	text: string,
	short: string | null | undefined,
	detail: string | null,
): { head: string; body: string | null } {
	const { first, clipped } = firstSentence(text);
	const parts = [short || clipped ? text.trim() : null, detail].filter(Boolean);
	return {
		head: short || first,
		body: parts.length > 0 ? parts.join("\n\n") : null,
	};
}
