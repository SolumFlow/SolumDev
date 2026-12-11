import { expect, test } from "bun:test";
import { formatActionReply } from "./format-action-reply";

test("a done action carries the note and the secret reference", () => {
	expect(
		formatActionReply({
			title: "Add the mail key",
			status: "done",
			note: "Used the production account",
			secretRef: "op://Solumdev/Mail/credential",
		}),
	).toBe(
		[
			'The user did the action "Add the mail key" (via Paradev).',
			"Note: Used the production account",
			"The secret is in op://Solumdev/Mail/credential",
		].join("\n"),
	);
});

test("a withdrawn action says so", () => {
	expect(formatActionReply({ title: "Publish", status: "cancelled" })).toBe(
		'The user withdrew the action "Publish" (via Paradev).',
	);
});
