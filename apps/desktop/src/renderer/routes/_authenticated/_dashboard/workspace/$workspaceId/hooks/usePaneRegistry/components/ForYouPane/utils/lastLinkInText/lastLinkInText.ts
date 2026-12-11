const LINK = /https:\/\/[^\s"'<>`)\]]+/g;
const TRAILING = /[.,;:!?]+$/;

/** The last https link in terminal output, without trailing punctuation. */
export function lastLinkInText(text: string): string | null {
	const links = text.match(LINK);
	const last = links?.at(-1);
	return last ? last.replace(TRAILING, "") : null;
}
