import { parseSupersetPageUrl } from "renderer/lib/parseSupersetPageUrl";
import type { SessionQuestionSet } from "renderer/routes/_authenticated/_dashboard/hooks/useSessionQuestions";
import { urlsInText } from "../../../../../../utils/pageLinks";

export interface QuestionLink {
	url: string;
	/** The session's own name for it; null for an address found in the text. */
	label: string | null;
	/** Set for a page of this app, which opens in a tab here. */
	slug: string | null;
	host: string;
}

const MAX_LINKS = 4;

/** What the user can open before they answer: the link the session gave, then the addresses in the text. */
export function questionLinks(
	question: SessionQuestionSet["questions"][number],
	webUrl: string,
): QuestionLink[] {
	const links = new Map<string, QuestionLink>();
	const add = (url: string, label: string | null) => {
		if (!URL.canParse(url)) return;
		const { protocol, host } = new URL(url);
		if (protocol !== "https:") return;
		const slug = parseSupersetPageUrl(url, webUrl);
		const key = slug ?? url;
		if (!links.has(key)) links.set(key, { url, label, slug, host });
	};
	if (question.link) add(question.link.url, question.link.label);
	const texts = [
		question.question,
		question.why,
		...question.options.map((option) => option.description),
	];
	for (const text of texts) {
		for (const url of urlsInText(text ?? "")) add(url, null);
	}
	return [...links.values()].slice(0, MAX_LINKS);
}
