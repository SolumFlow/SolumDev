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

const line = (text: string, short?: string) => ({
	text,
	short,
	detail: null,
	link: null,
});

test("the log reads dev first, then the plans, the night and what was cleaned up", () => {
	const lines = reportLines({
		...empty,
		cleanedUp: [line("3 workspaces archived")],
		night: [line("Test night: 14 checks on 2 computers", "14 checks ran")],
		release: [line("dev is green and ready for a release")],
		plans: [
			{
				planKey: "plans/invoices",
				title: "Invoices",
				from: "in progress 7/10",
				to: "completed",
				note: "waits on a check",
			},
		],
	});
	expect(lines.map((item) => item.key)).toEqual([
		"release-0",
		"plan-0",
		"night-0",
		"cleaned-0",
	]);
	expect(lines[1]).toMatchObject({
		text: "Invoices: in progress 7/10 → completed",
		detail: "waits on a check",
		planKey: "plans/invoices",
		about: { kind: "plan", name: "Invoices" },
	});
	expect(lines[2]?.short).toBe("14 checks ran");
	expect(lines[0]?.short).toBeNull();
});

test("a report that notes nothing has no log", () => {
	expect(reportLines(empty)).toEqual([]);
});
