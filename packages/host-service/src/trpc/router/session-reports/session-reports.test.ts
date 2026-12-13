import { Database } from "bun:sqlite";
import { afterEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import type { HostDb } from "../../../db";
import * as schema from "../../../db/schema";
import { projects, workspaces } from "../../../db/schema";
import { TerminalAgentStore } from "../../../terminal-agents";
import type { HostServiceContext } from "../../../types";
import { formatReportReply } from "./format-report-reply";
import { reportInputSchema } from "./report-schema";
import { MAX_REPORTS } from "./reports-file";
import { sessionReportsRouter } from "./session-reports";

const MIGRATIONS_FOLDER = resolve(import.meta.dir, "../../../../drizzle");

const roots: string[] = [];
afterEach(async () => {
	await Promise.all(
		roots.splice(0).map((root) => rm(root, { recursive: true, force: true })),
	);
});

async function setup() {
	const main = await mkdtemp(join(tmpdir(), "session-reports-"));
	roots.push(main);
	await mkdir(join(main, ".git"));
	const sqlite = new Database(":memory:");
	const bunDb = drizzle(sqlite, { schema });
	migrate(bunDb, { migrationsFolder: MIGRATIONS_FOLDER });
	const db = bunDb as unknown as HostDb;
	db.insert(projects).values({ id: "p-1", repoPath: main }).run();
	db.insert(workspaces)
		.values({
			id: "ws-1",
			projectId: "p-1",
			worktreePath: main,
			branch: "main",
			name: "foreman",
		})
		.run();
	const ctx = {
		isAuthenticated: true,
		db,
		runtime: {
			filesystem: {
				resolveWorkspaceRoot: (workspaceId: string) => {
					const row = db
						.select()
						.from(workspaces)
						.where(eq(workspaces.id, workspaceId))
						.get();
					if (!row) throw new Error(`Workspace not found: ${workspaceId}`);
					return row.worktreePath;
				},
			},
		},
		terminalAgentStore: new TerminalAgentStore(),
	} as unknown as HostServiceContext;
	return {
		main,
		caller: sessionReportsRouter.createCaller(ctx),
	};
}

const report = {
	key: "morning-2026-03-10",
	title: "Morning report 10 March",
	summary: "Two plans moved on; dev is green.",
	sections: {
		merged: [
			{ pr: 42, title: "Export invoices", url: "https://example.com/pr/42" },
		],
		decisions: [
			{
				id: "d-1",
				text: "I put the invoice plan first",
				undo: "Search goes first",
			},
			{ id: "d-2", text: "I archived two finished workspaces" },
		],
	},
};

test("a missing section is an empty list, and a link must be https", () => {
	const parsed = reportInputSchema.parse({ key: "k", title: "t" });
	expect(parsed.sections.night).toEqual([]);
	expect(parsed.sections.decisions).toEqual([]);
	expect(
		reportInputSchema.safeParse({
			...report,
			sections: { night: [{ text: "x", link: "http://example.com" }] },
		}).success,
	).toBe(false);
	expect(
		reportInputSchema.safeParse({
			...report,
			sections: { night: Array.from({ length: 51 }, () => ({ text: "x" })) },
		}).success,
	).toBe(false);
});

test("a report without the later fields stays valid, and one with them keeps them", () => {
	const old = reportInputSchema.parse({
		...report,
		sections: {
			night: [{ text: "14 checks on 2 computers" }],
			checks: [{ name: "e2e", outcome: "failed" }],
			decisions: [{ id: "d-1", text: "I put the invoice plan first" }],
		},
	});
	expect(old.sections.checkTotals).toBeUndefined();
	expect(old.sections.night[0]?.short).toBeUndefined();
	expect(old.sections.checks[0]?.cause).toBeUndefined();
	expect(old.sections.decisions[0]?.short).toBeUndefined();

	const next = reportInputSchema.parse({
		...report,
		sections: {
			night: [{ text: "14 checks on 2 computers", short: " 14 checks ran " }],
			checks: [
				{
					name: "e2e",
					outcome: "failed",
					cause: "One test hit its time limit",
				},
			],
			checkTotals: { ran: 86, passed: 5, failed: 2, averageMinutes: 47 },
			decisions: [
				{
					id: "d-1",
					text: "rerun --failed of job 12",
					short: "Two checks run again",
				},
			],
		},
	});
	expect(next.sections.checkTotals).toEqual({
		ran: 86,
		passed: 5,
		failed: 2,
		cancelled: 0,
		averageMinutes: 47,
	});
	expect(next.sections.night[0]?.short).toBe("14 checks ran");
	expect(next.sections.checks[0]?.cause).toBe("One test hit its time limit");
	expect(next.sections.decisions[0]?.short).toBe("Two checks run again");
	expect(
		reportInputSchema.safeParse({
			...report,
			sections: { checkTotals: { ran: -1, passed: 0, failed: 0 } },
		}).success,
	).toBe(false);
});

test("one report per key: a second publish replaces the first and does not notify again", async () => {
	const { caller } = await setup();
	const first = await caller.publish({
		workspaceId: "ws-1",
		terminalId: "t-1",
		report,
	});
	expect(first.replaced).toBe(false);
	const second = await caller.publish({
		workspaceId: "ws-1",
		terminalId: "t-1",
		createdBy: "voorman",
		report: { ...report, summary: "Updated." },
	});
	expect(second).toEqual({ id: first.id, replaced: true, notified: false });
	const { reports } = await caller.list({ projectId: "p-1" });
	expect(reports).toHaveLength(1);
	expect(reports[0]).toMatchObject({
		summary: "Updated.",
		createdBy: "voorman",
		readAt: null,
		sessionActive: false,
	});
});

test("a reply to a session that is gone stays with the report, and a report is answered once", async () => {
	const { caller } = await setup();
	const { id } = await caller.publish({
		workspaceId: "ws-1",
		terminalId: "t-1",
		report,
	});
	await caller.markRead({ id });
	expect(
		(await caller.list({ projectId: "p-1" })).reports[0]?.readAt,
	).toBeNumber();
	expect(
		await caller.reply({ id, undo: ["d-1"], text: "Fine otherwise" }),
	).toEqual({
		delivered: false,
	});
	const answered = await caller.list({ answered: true });
	expect(answered.reports.map((item) => item.reply)).toEqual([
		expect.objectContaining({
			undo: ["d-1"],
			text: "Fine otherwise",
			delivered: false,
		}),
	]);
	await expect(caller.reply({ id, text: "again" })).rejects.toThrow(
		"already answered",
	);
	await expect(
		caller.publish({ workspaceId: "ws-1", terminalId: "t-1", report }),
	).rejects.toThrow("already answered");
});

test("only the newest reports are kept", async () => {
	const { caller, main } = await setup();
	for (let day = 0; day < MAX_REPORTS + 2; day++) {
		await caller.publish({
			workspaceId: "ws-1",
			terminalId: "t-1",
			report: { ...report, key: `morning-${day}` },
		});
	}
	const files = await readdir(join(main, ".git", "paradev", "reports"));
	expect(files.filter((name) => name.endsWith(".json"))).toHaveLength(
		MAX_REPORTS,
	);
	const { reports } = await caller.list({ projectId: "p-1" });
	expect(reports.map((item) => item.key)).not.toContain("morning-0");
	expect(reports[0]?.key).toBe(`morning-${MAX_REPORTS + 1}`);
});

test("the reply names the decisions to undo and the message, or says all is fine", () => {
	const parsed = reportInputSchema.parse(report);
	expect(formatReportReply(parsed, { undo: [], text: "" })).toBe(
		'The user read your report "Morning report 10 March" and is fine with it (via Paradev).',
	);
	expect(
		formatReportReply(parsed, { undo: ["d-2"], text: "About PR #42: ship it" }),
	).toBe(
		[
			'The user answered your report "Morning report 10 March" (via Paradev).',
			"Undo these decisions:",
			"- d-2: I archived two finished workspaces",
			"Message: About PR #42: ship it",
		].join("\n"),
	);
});

test("a broken report file is left out", async () => {
	const { caller, main } = await setup();
	await caller.publish({ workspaceId: "ws-1", terminalId: "t-1", report });
	await writeFile(
		join(main, ".git", "paradev", "reports", "broken.json"),
		"{ nope",
	);
	expect((await caller.list({ projectId: "p-1" })).reports).toHaveLength(1);
});

test("an answer may only turn around decisions the report still has", async () => {
	const { caller } = await setup();
	const { id } = await caller.publish({
		workspaceId: "ws-1",
		terminalId: "t-1",
		report,
	});
	await expect(caller.reply({ id, undo: ["d-9"] })).rejects.toThrow(
		"no decision d-9",
	);
	expect((await caller.list({})).reports[0]?.reply).toBeNull();
});

test("a report too large to read back is refused when published", async () => {
	const { caller } = await setup();
	const many = Array.from({ length: 50 }, () => ({
		text: "é".repeat(500),
		detail: "é".repeat(2000),
	}));
	await expect(
		caller.publish({
			workspaceId: "ws-1",
			terminalId: "t-1",
			report: {
				...report,
				sections: { night: many, release: many, cleanedUp: many },
			},
		}),
	).rejects.toThrow("larger than");
	expect((await caller.list({})).reports).toEqual([]);
});

test("an answer that never reached its session outlives the newer reports", async () => {
	const { caller } = await setup();
	const { id } = await caller.publish({
		workspaceId: "ws-1",
		terminalId: "t-1",
		report: { ...report, key: "oldest" },
	});
	await caller.reply({ id, text: "keep me" });
	for (let day = 0; day < MAX_REPORTS; day++) {
		await caller.publish({
			workspaceId: "ws-1",
			terminalId: "t-1",
			report: { ...report, key: `morning-${day}` },
		});
	}
	const { reports } = await caller.list({ answered: true });
	expect(reports.map((item) => item.key)).toEqual(["oldest"]);
});
