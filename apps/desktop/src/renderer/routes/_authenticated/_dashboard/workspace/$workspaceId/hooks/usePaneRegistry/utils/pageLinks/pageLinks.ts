import { withOwnDomainTwins } from "@superset/shared/own-domains";
import { parseSupersetPageUrl } from "renderer/lib/parseSupersetPageUrl";

export type PageLink = { slug: string; url: string };

/** Every Superset page a text links, once each, in the order it first names them. */
export type PageLinkFinder = (text: string) => PageLink[];

const URL_PATTERN = /https?:\/\/[^\s\p{Cc}<>"'`()[\]{}\\|^]+/gu;
const TRAILING_PUNCTUATION = /[.,;:!?*_~]+$/;

/** Every web address in a text, without the punctuation that ends a sentence. */
export function urlsInText(text: string): string[] {
	return [...text.matchAll(URL_PATTERN)].map(([url]) =>
		url.replace(TRAILING_PUNCTUATION, ""),
	);
}

function pageUrlPrefixes(webUrl: string): string[] {
	try {
		return withOwnDomainTwins([new URL(webUrl).origin]).map(
			(origin) => `${origin}/page/`,
		);
	} catch {
		return [];
	}
}

/**
 * Bound to the web origin once, because the transcript asks about every tool
 * output on every update and most of them link no page at all.
 */
export function pageLinkFinder(webUrl: string): PageLinkFinder {
	const prefixes = pageUrlPrefixes(webUrl);
	return (text) => {
		if (!prefixes.some((prefix) => text.includes(prefix))) return [];
		const links = new Map<string, PageLink>();
		for (const url of urlsInText(text)) {
			if (!prefixes.some((prefix) => url.startsWith(prefix))) continue;
			const slug = parseSupersetPageUrl(url, webUrl);
			if (slug && !links.has(slug)) links.set(slug, { slug, url });
		}
		return [...links.values()];
	};
}
