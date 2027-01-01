import { describe, expect, test } from "bun:test";
import { mockUpText } from "./mockUpText";

describe("mockUpText", () => {
	test("the first sentence is the title, the address is left out", () => {
		expect(
			mockUpText(
				"Week planner with drag and drop. Can I build it like this? https://app.example.com/page/week-planner",
			),
		).toEqual({
			title: "Week planner with drag and drop",
			rest: "Can I build it like this?",
		});
	});

	test("leaves out an address in front and one between brackets", () => {
		expect(
			mockUpText("Mock-up: https://example.com/a Is this good to build?").title,
		).toBe("Is this good to build?");
		expect(mockUpText("Good to build? (https://example.com/a)")).toEqual({
			title: "Good to build?",
			rest: "",
		});
	});

	test("keeps an address that is part of a sentence", () => {
		expect(mockUpText("Look at https://example.com/a first.").title).toBe(
			"Look at https://example.com/a first",
		);
	});

	test("a long first sentence is cut in the title and whole in the text", () => {
		const long = `${"Is this layout of the page good ".repeat(5)}to build?`;
		const { title, rest } = mockUpText(long);
		expect(title.length).toBeLessThanOrEqual(91);
		expect(title.endsWith("…")).toBe(true);
		expect(rest).toBe(long);
	});
});
