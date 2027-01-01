const MAX_TITLE = 90;
const STANDALONE_LINK =
	/(?:^|(?<=[.?!:]\s)|\()(?:mock-?up\s*:\s*)?https:\/\/[^\s)]+\)?\s*/gi;
const SENTENCE_END = /[.?!](\s|$)/;

/**
 * The text of a mock-up question as a title and what comes after it. An
 * address that stands on its own is left out: a button opens it.
 */
export function mockUpText(text: string): { title: string; rest: string } {
	const clean = text.replace(STANDALONE_LINK, "").trim();
	const line = clean.replace(/\s+/g, " ");
	const end = line.search(SENTENCE_END);
	const sentence = end === -1 ? line : line.slice(0, end + 1);
	if (sentence.length > MAX_TITLE) {
		const space = sentence.lastIndexOf(" ", MAX_TITLE);
		return {
			title: `${sentence.slice(0, space > 0 ? space : MAX_TITLE)}…`,
			rest: clean,
		};
	}
	const endInText = clean.search(SENTENCE_END);
	return {
		title: sentence.replace(/\.$/, ""),
		rest: endInText === -1 ? "" : clean.slice(endInText + 1).trim(),
	};
}
