import { expect, test } from "bun:test";
import { headAndBody } from "./headAndBody";

test("a short line with nothing behind it has no body", () => {
	expect(headAndBody("3 workspaces archived", null, null)).toEqual({
		head: "3 workspaces archived",
		body: null,
	});
});

test("the writer's short version shows first, the exact text opens under it", () => {
	expect(
		headAndBody("rerun --failed of job 12", "Two checks run again", null),
	).toEqual({ head: "Two checks run again", body: "rerun --failed of job 12" });
});

test("without a short version the first sentence shows, the whole text and the detail open", () => {
	expect(
		headAndBody("dev is red. Not ready for a release.", undefined, "ci, speed"),
	).toEqual({
		head: "dev is red.",
		body: "dev is red. Not ready for a release.\n\nci, speed",
	});
	expect(headAndBody("One line", null, "the detail").body).toBe("the detail");
});
