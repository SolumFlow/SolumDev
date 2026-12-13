const MAX_LENGTH = 140;

/** The start of a text that fits one line: its first sentence, cut at a word when that is long too. */
export function firstSentence(text: string): {
	first: string;
	/** The text holds more than `first` shows. */
	clipped: boolean;
} {
	const whole = text.trim();
	const line = whole.split("\n", 1)[0] ?? "";
	const end = line.search(/[.!?](\s|$)/);
	let first = end === -1 ? line : line.slice(0, end + 1);
	if (first.length > MAX_LENGTH) {
		const space = first.lastIndexOf(" ", MAX_LENGTH);
		first = `${first.slice(0, space > 0 ? space : MAX_LENGTH)}…`;
	}
	return { first, clipped: first !== whole };
}
