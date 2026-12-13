import { describe, expect, test } from "bun:test";
import { firstSentence } from "./firstSentence";

describe("firstSentence", () => {
	test("stops at the end of the first sentence", () => {
		expect(firstSentence("Which zone? The calendar's or yours.")).toBe(
			"Which zone?",
		);
	});

	test("keeps a text without a full stop whole", () => {
		expect(firstSentence("  Which  zone ")).toBe("Which zone");
	});

	test("cuts a long sentence at a word", () => {
		const title = firstSentence(
			"Should events from a shared calendar that the owner has hidden still show under you?",
		);
		expect(title.endsWith("…")).toBe(true);
		expect(title.length).toBeLessThanOrEqual(61);
		expect(title).toBe(
			"Should events from a shared calendar that the owner has…",
		);
	});
});
