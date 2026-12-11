import { describe, expect, test } from "bun:test";
import { lastLinkInText } from "./lastLinkInText";

describe("lastLinkInText", () => {
	test("takes the last https link and drops the full stop after it", () => {
		expect(
			lastLinkInText(
				"see https://example.com/a\nOpen (https://login.example.com/device?code=AB-12).\n",
			),
		).toBe("https://login.example.com/device?code=AB-12");
		expect(lastLinkInText("http://plain.example.com only")).toBeNull();
	});
});
