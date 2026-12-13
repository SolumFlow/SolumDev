import { expect, test } from "bun:test";
import { firstSentence } from "./firstSentence";

test("a short line shows whole", () => {
	expect(firstSentence("Three workspaces archived")).toEqual({
		first: "Three workspaces archived",
		clipped: false,
	});
});

test("only the first sentence shows, and the rest is one click away", () => {
	expect(
		firstSentence("Nothing new went to dev. Six pull requests wait."),
	).toEqual({ first: "Nothing new went to dev.", clipped: true });
	expect(firstSentence("First line\nsecond line").first).toBe("First line");
});

test("a dot inside a version or a number is not the end of a sentence", () => {
	expect(firstSentence("Updated to 1.4.2 on the server").clipped).toBe(false);
});

test("a long sentence without an end is cut at a word", () => {
	const long = Array.from({ length: 40 }, () => "word").join(" ");
	const { first, clipped } = firstSentence(long);
	expect(first.length).toBeLessThanOrEqual(141);
	expect(first.endsWith(" word…") || first.endsWith("word…")).toBe(true);
	expect(clipped).toBe(true);
});
