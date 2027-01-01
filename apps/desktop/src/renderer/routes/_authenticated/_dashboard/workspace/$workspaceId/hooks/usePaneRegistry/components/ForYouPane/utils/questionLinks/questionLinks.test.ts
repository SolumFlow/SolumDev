import { expect, test } from "bun:test";
import { questionLinks } from "./questionLinks";

const WEB = "https://app.superset.sh";
const question = {
	header: "Settings",
	question: "Is the new version good to build?",
	options: [{ label: "Yes" }, { label: "No" }],
};

test("finds the page of a mock-up in the text of the question", () => {
	expect(
		questionLinks(
			{
				...question,
				question: "Is it good? See https://app.paradev.com/page/settings-z1.",
			},
			WEB,
		),
	).toEqual([
		{
			url: "https://app.paradev.com/page/settings-z1",
			label: null,
			slug: "settings-z1",
			host: "app.paradev.com",
		},
	]);
});

test("puts the session's own link first and shows the same page once", () => {
	const links = questionLinks(
		{
			...question,
			link: { label: "Mock-up", url: `${WEB}/page/settings-z1` },
			why: `It changes ${WEB}/page/settings-z1, see https://github.com/a/b/pull/7`,
		},
		WEB,
	);
	expect(links.map(({ label, slug, host }) => [label, slug, host])).toEqual([
		["Mock-up", "settings-z1", "app.superset.sh"],
		[null, null, "github.com"],
	]);
});

test("a question without an address has no links", () => {
	expect(questionLinks(question, WEB)).toEqual([]);
});
