import { expect, test } from "bun:test";
import { parsePlanFrontmatter } from "./parse-plan-frontmatter";

test("reads the keys a plan file uses", () => {
	const parsed = parsePlanFrontmatter(
		[
			"---",
			'title: "Lists from a local database"',
			"description: 'It''s fast'",
			"status: in-progress",
			"priority: P2",
			"effort: 2h30",
			'issue: ""',
			'tags: [desktop, "host, service", cli]',
			"blockedBy: []",
			"created: 2026-12-11",
			"---",
			"",
			"# Lists",
		].join("\n"),
	);
	expect(parsed.fields).toEqual({
		title: "Lists from a local database",
		description: "It's fast",
		status: "in-progress",
		priority: "P2",
		effort: "2h30",
		issue: "",
		tags: ["desktop", "host, service", "cli"],
		blockedBy: [],
		created: "2026-12-11",
	});
	expect(parsed.heading).toBe("Lists");
});

test("reads the keys a phase file uses", () => {
	const parsed = parsePlanFrontmatter(
		'---\nphase: 4\ntitle: "Mail from the box"\nstatus: completed\ndependencies: [1, 2, 3]\n---\n',
	);
	expect(parsed.fields).toMatchObject({
		phase: 4,
		status: "completed",
		dependencies: [1, 2, 3],
	});
});

test("a file without frontmatter gives its heading", () => {
	const parsed = parsePlanFrontmatter(
		"# Phase 01 — Turn on the language\n\n## Context\n",
	);
	expect(parsed).toEqual({
		fields: {},
		heading: "Phase 01 — Turn on the language",
		hasFrontmatter: false,
	});
});

test("an unclosed block is not frontmatter, and nested keys are skipped", () => {
	expect(parsePlanFrontmatter("---\ntitle: x\n").hasFrontmatter).toBe(false);
	const nested = parsePlanFrontmatter(
		"---\ntitle: x\nmeta:\n  owner: y\n---\n",
	);
	expect(nested.fields).toEqual({ title: "x", meta: null });
});
