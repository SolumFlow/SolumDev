const MAX = 60;

/** The first sentence of a text, cut at a word when it is long, as a title for a question without one. */
export function firstSentence(text: string): string {
	const clean = text.trim().replace(/\s+/g, " ");
	const end = clean.search(/[.?!](\s|$)/);
	const sentence = end === -1 ? clean : clean.slice(0, end + 1);
	if (sentence.length <= MAX) return sentence;
	const cut = sentence.slice(0, MAX);
	const space = cut.lastIndexOf(" ");
	return `${cut.slice(0, space > 0 ? space : MAX)}…`;
}
