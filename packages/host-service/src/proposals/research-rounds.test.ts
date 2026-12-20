import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { KnownProposal } from "./judge-candidates";
import { type ResearchReport, researchReportSchema } from "./research-report";
import { ResearchRounds, weekOf } from "./research-rounds";
import { summarizeRounds } from "./round-summary";

const HOUR = 3_600_000;
let dir = "";
let now = 0;
let rounds: ResearchRounds;

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "research-rounds-"));
	now = new Date(2026, 11, 14, 6).getTime();
	rounds = new ResearchRounds(dir, "team-a", () => now);
});
afterEach(() => rm(dir, { recursive: true, force: true }));

function report(
	proposals: { key: string; title?: string; reopens?: string }[],
	fields: Partial<ResearchReport> = {},
): ResearchReport {
	return researchReportSchema.parse({
		title: "Week 51",
		date: "2026-12-14",
		period: { from: "2026-12-07", to: "2026-12-13" },
		sources: [{ name: "Questions", read: true }],
		findings: [],
		outcome: "Three shops asked the same.",
		proposals: proposals.map(({ key, title, reopens }) => ({
			recognitionKey: key,
			title: title ?? key,
			problem: "Loan bikes stay lent.",
			recommendation: "Put them back.",
			effort: "Small",
			whyNow: "Three shops in four weeks.",
			...(reopens
				? { reopens: { proposalId: reopens, newEvidence: "Two more shops." } }
				: {}),
		})),
		...fields,
	});
}

function known(
	proposalId: string,
	recognitionKey: string,
	state: KnownProposal["state"],
): KnownProposal {
	return {
		proposal: {
			proposalId,
			recognitionKey,
			decision: state === "open" || state === "unknown" ? null : state,
		},
		state,
	};
}

const claim = (holder = "one") =>
	rounds.claim({ type: "weekly", holder, leaseMs: HOUR });

async function claimed(holder?: string) {
	const result = await claim(holder);
	if (result.kind !== "claimed") throw new Error(`not claimed: ${result.kind}`);
	return result;
}

test("the week starts on Monday, in the time zone that was asked for", () => {
	const sundayLate = Date.parse("2026-12-21T02:30:00Z");
	expect(weekOf(sundayLate, "America/Asuncion")).toBe("2026-12-14");
	expect(weekOf(sundayLate, "Europe/Brussels")).toBe("2026-12-21");
});

test("a week without an insight is a finished round with a date and no proposals", async () => {
	const { claimId } = await claimed();
	await rounds.recordResearch(claimId, report([]), []);
	await rounds.recordReport(claimId, { id: "r-1", version: 1, url: null });

	expect(await rounds.finish(claimId, 3)).toMatchObject({ kind: "ok" });
	expect(await claim("two")).toMatchObject({ kind: "finished" });
	expect(summarizeRounds(await rounds.finished(), null)).toEqual({
		finishedAt: now,
		sources: [{ name: "Questions", read: true, problem: null }],
		proposals: 0,
		skipped: 0,
		usagePercent: 3,
		decisions: null,
	});
});

test("the same idea three times in one report is offered once", async () => {
	const { claimId } = await claimed();
	const result = await rounds.recordResearch(
		claimId,
		report([
			{ key: "loan bike / shop / back in plan" },
			{ key: "Loan bike, shop, back in plan", title: "Another title" },
			{ key: "LOAN BIKE – SHOP – BACK IN PLÁN" },
		]),
		[],
	);
	expect(
		result.kind === "ok" && [
			result.round.research?.offered.length,
			result.round.research?.skipped.map(({ skipped }) => skipped),
		],
	).toEqual([1, ["twice-in-report", "twice-in-report"]]);
});

test("what is open, parked, planned or declined does not come back under another title", async () => {
	const { claimId } = await claimed();
	const before = [
		known("p-parked", "parked idea", "later"),
		known("p-declined", "declined idea", "decline"),
		known("p-open", "open idea", "open"),
	];
	const result = await rounds.recordResearch(
		claimId,
		report([
			{ key: "Parked idea", title: "Fresh name" },
			{ key: "Declined idea", title: "Fresh name" },
			{ key: "Open idea", title: "Fresh name" },
		]),
		before,
	);
	expect(result).toMatchObject({
		kind: "ok",
		round: {
			research: {
				offered: [],
				skipped: [
					{ skipped: "parked", earlierProposalId: "p-parked" },
					{ skipped: "declined", earlierProposalId: "p-declined" },
					{ skipped: "already-open", earlierProposalId: "p-open" },
				],
			},
		},
	});
});

test("new evidence brings a declined idea back with the earlier decision, but not a parked one", async () => {
	const { claimId } = await claimed();
	const result = await rounds.recordResearch(
		claimId,
		report([
			{ key: "declined idea", reopens: "p-declined" },
			{ key: "parked idea", reopens: "p-parked" },
		]),
		[
			known("p-declined", "declined idea", "decline"),
			known("p-parked", "parked idea", "later"),
		],
	);
	expect(result).toMatchObject({
		kind: "ok",
		round: {
			research: {
				offered: [{ earlierProposalId: "p-declined" }],
				skipped: [{ skipped: "parked" }],
			},
		},
	});
});

test("two claims at once give one round; only an expired holder is replaced", async () => {
	const both = await Promise.all([claim("one"), claim("two")]);
	expect(both.map(({ kind }) => kind).sort()).toEqual(["claimed", "running"]);
	const first = both.find((result) => result.kind === "claimed");
	const firstId = first?.kind === "claimed" ? first.claimId : "";

	now += HOUR - 1;
	expect(await claim("three")).toMatchObject({ kind: "running" });
	await rounds.heartbeat(firstId, HOUR);
	now += HOUR - 1;
	expect(await claim("three")).toMatchObject({ kind: "running" });

	now += 1;
	expect(await claim("three")).toMatchObject({ kind: "claimed" });
	expect(await rounds.heartbeat(firstId, HOUR)).toEqual({ kind: "lost" });
});

test("after a crash the round goes on at the missing task, with one report", async () => {
	const first = await claimed("one");
	const found = report([{ key: "idea a" }, { key: "idea b" }]);
	await rounds.recordResearch(first.claimId, found, []);
	await rounds.recordReport(first.claimId, {
		id: "r-1",
		version: 1,
		url: null,
	});
	await rounds.recordTask(first.claimId, "idea a", "t-a");
	now += HOUR;

	const second = await claimed("two");
	expect(second).toMatchObject({
		next: "task",
		research: found,
		round: { report: { id: "r-1" } },
	});
	expect(
		await rounds.recordReport(second.claimId, {
			id: "r-2",
			version: 1,
			url: null,
		}),
	).toMatchObject({
		kind: "already-recorded",
		round: { report: { id: "r-1" } },
	});
	expect(await rounds.finish(second.claimId, null)).toMatchObject({
		kind: "not-yet",
		next: "task",
	});
	expect(
		await rounds.recordTask(second.claimId, "idea b", "t-b"),
	).toMatchObject({ kind: "ok", next: "finish" });
	expect(await rounds.finish(second.claimId, null)).toMatchObject({
		kind: "ok",
	});
});

test("a source that failed leaves the rest and shows as missing", async () => {
	const { claimId } = await claimed();
	await rounds.recordResearch(
		claimId,
		report([{ key: "idea a" }], {
			sources: [
				{ name: "Questions", read: true },
				{ name: "Counts", read: false, problem: "No answer" },
			],
		}),
		[],
	);
	await rounds.recordReport(claimId, { id: "r-1", version: 1, url: null });
	await rounds.recordTask(claimId, "idea a", "t-a");
	await rounds.finish(claimId, null);

	expect(summarizeRounds(await rounds.finished(), null)).toMatchObject({
		proposals: 1,
		sources: [{ read: true }, { read: false, problem: "No answer" }],
	});
});

test("the figures count what was decided on the proposals of these rounds", async () => {
	const { claimId } = await claimed();
	await rounds.recordResearch(
		claimId,
		report([{ key: "a" }, { key: "b" }, { key: "c" }]),
		[],
	);
	await rounds.recordReport(claimId, { id: "r-1", version: 1, url: null });
	for (const key of ["a", "b", "c"]) {
		await rounds.recordTask(claimId, key, `t-${key}`);
	}
	await rounds.finish(claimId, null);

	const summary = summarizeRounds(await rounds.finished(), [
		known("p-a", "A", "plan"),
		known("p-b", "b", "decline"),
		known("p-c", "c", "open"),
		known("p-old", "from before", "plan"),
	]);
	expect(summary?.decisions).toEqual({ decided: 2, workable: 1, planned: 1 });
});

test("a report with a fourth proposal, two questions or a fact without a source is refused", () => {
	const valid = report([{ key: "a" }]);
	const refused = [
		{ ...valid, proposals: Array(4).fill(valid.proposals[0]) },
		{ ...valid, proposals: [{ ...valid.proposals[0], questions: [] }] },
		{ ...valid, findings: [{ text: "Sure", kind: "fact", sources: [] }] },
		{ ...valid, start: "build" },
	];
	expect(
		refused.map((one) => researchReportSchema.safeParse(one).success),
	).toEqual([false, false, false, false]);
});

test("two sessions under one name do not both hold the round", async () => {
	const first = await claimed("one");
	const second = await claimed("one");
	expect(await rounds.heartbeat(first.claimId, HOUR)).toEqual({ kind: "lost" });
	expect(await rounds.heartbeat(second.claimId, HOUR)).toMatchObject({
		kind: "ok",
	});
});

test("a late writer cannot swap the report another session recorded", async () => {
	const first = await claimed("one");
	now += HOUR;
	const second = await claimed("two");
	const found = report([{ key: "idea b" }]);
	await Promise.all([
		rounds.recordResearch(second.claimId, found, []),
		rounds.recordResearch(first.claimId, report([{ key: "idea a" }]), []),
	]);
	expect(await claimed("two")).toMatchObject({
		research: found,
		round: { research: { offered: [{ recognitionKey: "idea b" }] } },
	});
});

test("without a source an idea from an earlier round stays out, unless it names its task", async () => {
	const { claimId } = await claimed();
	await rounds.recordResearch(claimId, report([{ key: "idea a" }]), null);
	await rounds.recordReport(claimId, { id: "r-1", version: 1, url: null });
	await rounds.recordTask(claimId, "idea a", "EX-12");
	await rounds.finish(claimId, null);
	now += 7 * 24 * HOUR;

	const next = await claimed();
	expect(
		await rounds.recordResearch(
			next.claimId,
			report([{ key: "Idea A" }]),
			null,
		),
	).toMatchObject({
		kind: "ok",
		round: {
			research: {
				compared: false,
				offered: [],
				skipped: [{ skipped: "offered-before", earlierProposalId: "EX-12" }],
			},
		},
	});
	expect(
		await rounds.recordResearch(
			next.claimId,
			report([{ key: "idea a", reopens: "EX-12" }]),
			null,
		),
	).toMatchObject({
		kind: "ok",
		round: { research: { offered: [{ earlierProposalId: "EX-12" }] } },
	});
});
