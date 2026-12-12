import { describe, expect, test } from "bun:test";
import type { SessionRow } from "../deriveSessionRows";
import { sortAndGroupSessions, sortSessions } from "./sortAndGroupSessions";

function row(
	name: string,
	waitingOn: SessionRow["waitingOn"],
	checks: SessionRow["checks"] = null,
	plan: string | null = null,
	isVoorman = false,
): SessionRow {
	return {
		workspaceId: name,
		name,
		branch: name,
		agentStatus: "idle",
		lastAgentEventAt: null,
		agentTerminalId: null,
		terminals: [],
		agentSessions: [],
		waitingOn,
		activity: {
			unreadable: false,
			plan,
			phase: null,
			step: null,
			needs: null,
			isVoorman,
			updatedAt: "2026-12-11T12:00:00Z",
			staleForMs: null,
		},
		checks,
		worktree: null,
		ports: [],
	};
}

function check(state: "queued" | "running" | "passed" | "failed") {
	return {
		name: "e2e",
		state,
		position: undefined,
		since: null,
		detail: null,
		stale: false,
	};
}

const IDLE = row("idle", { kind: "idle" }, null, "Plan A");
const ASKING = row(
	"asking",
	{ kind: "questions", count: 1, failed: false },
	[check("passed")],
	"Plan B",
);
const QUEUED = row(
	"Queued",
	{ kind: "queued", check: check("queued") },
	[check("queued")],
	"Plan A",
);
const RED = row("broken", { kind: "working" }, [check("failed")]);
const VOORMAN = row("voorman", { kind: "working" }, null, null, true);
const ROWS = [ASKING, QUEUED, RED, IDLE, VOORMAN];
const names = (rows: SessionRow[]) => rows.map((item) => item.name);

describe("sortSessions", () => {
	test.each([
		["session", ["asking", "broken", "idle", "Queued"]],
		["status", ["asking", "Queued", "broken", "idle"]],
		["checks", ["broken", "Queued", "asking", "idle"]],
	] as const)("sorts on %s both ways", (column, ascending) => {
		const rows = ROWS.filter((item) => item !== VOORMAN);
		expect(names(sortSessions(rows, { column, direction: "asc" }))).toEqual([
			...ascending,
		]);
		expect(names(sortSessions(rows, { column, direction: "desc" }))).toEqual(
			[...ascending].reverse(),
		);
	});
});

describe("sortAndGroupSessions", () => {
	test("by plan keeps plan groups and sorts inside them", () => {
		const { voorman, groups } = sortAndGroupSessions(
			ROWS,
			{ column: "session", direction: "asc" },
			"plan",
		);
		expect(voorman).toBe(VOORMAN);
		expect(groups.map((group) => names(group.rows))).toEqual([
			["asking"],
			["idle", "Queued"],
			["broken"],
		]);
	});

	test("by status follows the status order", () => {
		const { groups } = sortAndGroupSessions(ROWS, undefined, "status");
		expect(groups.map((group) => group.key)).toEqual([
			"you",
			"check",
			"working",
			"idle",
		]);
	});

	test("without grouping one list, without the voorman", () => {
		const { groups } = sortAndGroupSessions(ROWS, undefined, "none");
		expect(groups.map((group) => names(group.rows))).toEqual([
			["asking", "Queued", "broken", "idle"],
		]);
	});
});
