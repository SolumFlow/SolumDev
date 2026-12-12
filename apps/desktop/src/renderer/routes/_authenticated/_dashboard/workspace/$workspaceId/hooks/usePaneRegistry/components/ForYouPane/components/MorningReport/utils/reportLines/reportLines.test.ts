import { expect, test } from "bun:test";
import { reportLines } from "./reportLines";

const empty = {
	release: [],
	cleanedUp: [],
	night: [],
	checks: [],
	merged: [],
	plans: [],
	decisions: [],
};

test("plans, pull requests and checks carry what a reaction is about", () => {
	const lines = reportLines({
		...empty,
		plans: [
			{
				planKey: "plans/invoices",
				title: "Invoices",
				from: "in progress 7/10",
				to: "completed",
				note: null,
			},
		],
		merged: [
			{
				pr: 42,
				title: "Export",
				url: null,
				mergedAt: null,
				branch: "example/export",
			},
		],
		checks: [
			{
				name: "e2e",
				branch: "example/export",
				pr: null,
				outcome: "failed",
				minutes: 38.4,
				computer: "build server",
				log: null,
			},
		],
	});
	expect(lines.plans[0]).toMatchObject({
		text: "Invoices",
		detail: "in progress 7/10 → completed",
		about: { kind: "plan", name: "Invoices" },
	});
	expect(lines.merged[0]?.about).toEqual({ kind: "pr", name: "#42" });
	expect(lines.checks[0]).toMatchObject({
		text: "e2e · example/export",
		detail: "build server",
		minutes: 38.4,
		outcome: "failed",
		about: { kind: "check", name: "e2e example/export" },
	});
	expect(reportLines(empty).night).toEqual([]);
});
