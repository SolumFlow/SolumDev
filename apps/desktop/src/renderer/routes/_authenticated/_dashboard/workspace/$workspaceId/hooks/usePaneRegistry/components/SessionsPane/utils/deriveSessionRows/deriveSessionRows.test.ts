import { describe, expect, test } from "bun:test";
import type { DashboardSidebarPort } from "renderer/routes/_authenticated/_dashboard/components/DashboardSidebar/hooks/useDashboardSidebarPortsData";
import type { WorkspaceSessionStatus } from "../../hooks/useSessionStatus";
import {
	deriveSessionRows,
	NO_STEP_AFTER_MS,
	type SessionSourceWorkspace,
	STALE_ACTIVITY_AFTER_MS,
	STALE_CHECK_AFTER_MS,
} from "./deriveSessionRows";

const NOW = Date.parse("2026-12-08T21:00:00Z");

function workspace(
	id: string,
	overrides: Partial<SessionSourceWorkspace> = {},
): SessionSourceWorkspace {
	return {
		id,
		name: id,
		branch: `branch-${id}`,
		projectId: "crm-test",
		hostType: "local-device",
		agentStatus: "idle",
		lastAgentEventAt: NOW - 60_000,
		seenMarks: { terminals: [] },
		...overrides,
	};
}

function derive(
	workspaces: SessionSourceWorkspace[],
	statuses: WorkspaceSessionStatus[] = [],
	ports: DashboardSidebarPort[] = [],
) {
	const portsByWorkspaceId = new Map<string, DashboardSidebarPort[]>();
	for (const port of ports) {
		portsByWorkspaceId.set(port.workspaceId, [
			...(portsByWorkspaceId.get(port.workspaceId) ?? []),
			port,
		]);
	}
	return deriveSessionRows(
		{
			projectId: "crm-test",
			workspaces,
			statuses: new Map(statuses.map((status) => [status.workspaceId, status])),
			portsByWorkspaceId,
		},
		NOW,
	);
}

function checks(
	workspaceId: string,
	list: {
		name: string;
		state: "queued" | "running" | "passed" | "failed";
		position?: number;
		since?: string;
	}[],
): WorkspaceSessionStatus {
	return {
		workspaceId,
		checks: {
			unreadable: false,
			value: {
				checks: list.map((check) => ({ position: undefined, ...check })),
				updatedAt: "2026-12-08T20:59:00Z",
			},
		},
	};
}

describe("project filter", () => {
	test("keeps only local workspaces of the current project", () => {
		const rows = derive([
			workspace("a"),
			workspace("other-project", { projectId: "paradev" }),
			workspace("session", { projectId: null }),
			workspace("remote", { hostType: "remote-device" }),
		]);
		expect(rows.map((row) => row.workspaceId)).toEqual(["a"]);
	});

	test("shows nothing when the open workspace has no project", () => {
		const rows = deriveSessionRows(
			{
				projectId: null,
				workspaces: [workspace("a", { projectId: null })],
				statuses: new Map(),
				portsByWorkspaceId: new Map(),
			},
			NOW,
		);
		expect(rows).toEqual([]);
	});
});

describe("waiting on", () => {
	test("a permission prompt waits on you, a failure is a failure", () => {
		const [you, failed] = derive([
			workspace("you", { agentStatus: "permission" }),
			workspace("failed", { agentStatus: "failed" }),
		]);
		expect(you?.waitingOn).toEqual({ kind: "you", needs: null });
		expect(failed?.waitingOn).toEqual({ kind: "failed" });
	});

	test("a check in the queue shows its place, even for a quiet working agent", () => {
		const [row] = derive(
			[
				workspace("a", {
					agentStatus: "working",
					lastAgentEventAt: NOW - NO_STEP_AFTER_MS * 2,
				}),
			],
			[checks("a", [{ name: "e2e", state: "queued", position: 2 }])],
		);
		expect(row?.waitingOn.kind).toBe("queued");
		if (row?.waitingOn.kind === "queued") {
			expect(row.waitingOn.check.position).toBe(2);
		}
	});

	test("a running check is reported as running", () => {
		const [row] = derive(
			[workspace("a", { agentStatus: "working" })],
			[checks("a", [{ name: "ci:local", state: "running" }])],
		);
		expect(row?.waitingOn.kind).toBe("check-running");
	});

	test("a working agent without an event for fifteen minutes has finished no step", () => {
		const [row] = derive(
			[
				workspace("a", {
					agentStatus: "working",
					lastAgentEventAt: NOW - NO_STEP_AFTER_MS,
				}),
			],
			[checks("a", [{ name: "typecheck", state: "passed" }])],
		);
		expect(row?.waitingOn).toEqual({
			kind: "no-step",
			sinceMs: NO_STEP_AFTER_MS,
		});
	});

	test("a recently active agent works; finished is review; otherwise idle", () => {
		const rows = derive([
			workspace("working", {
				agentStatus: "working",
				lastAgentEventAt: NOW - 1_000,
			}),
			workspace("review", { agentStatus: "review" }),
			workspace("idle"),
		]);
		expect(
			Object.fromEntries(
				rows.map((row) => [row.workspaceId, row.waitingOn.kind]),
			),
		).toEqual({
			working: "working",
			review: "review",
			idle: "idle",
		});
	});
});

describe("activity and files", () => {
	test("reports plan, phase and step, and marks a report older than two hours", () => {
		const fresh = "2026-12-08T20:30:00Z";
		const old = new Date(NOW - STALE_ACTIVITY_AFTER_MS - 60_000).toISOString();
		const rows = derive(
			[workspace("fresh"), workspace("old")],
			[
				{
					workspaceId: "fresh",
					session: {
						unreadable: false,
						value: {
							plan: "Postvak-filters",
							phase: { current: 2, total: 4, name: "Regels opslaan" },
							step: "Regels opslaan in de database",
							updatedAt: fresh,
						},
					},
				},
				{
					workspaceId: "old",
					session: { unreadable: false, value: { step: "x", updatedAt: old } },
				},
			],
		);
		const byId = new Map(rows.map((row) => [row.workspaceId, row]));
		expect(byId.get("fresh")?.activity).toEqual({
			unreadable: false,
			plan: "Postvak-filters",
			phase: { current: 2, total: 4, name: "Regels opslaan" },
			step: "Regels opslaan in de database",
			needs: null,
			isVoorman: false,
			updatedAt: fresh,
			staleForMs: null,
		});
		const oldActivity = byId.get("old")?.activity;
		expect(oldActivity?.unreadable === false && oldActivity.staleForMs).toBe(
			STALE_ACTIVITY_AFTER_MS + 60_000,
		);
	});

	test("passes unreadable files through and leaves absent ones empty", () => {
		const rows = derive(
			[workspace("bad"), workspace("none")],
			[
				{
					workspaceId: "bad",
					session: { unreadable: true },
					checks: { unreadable: true },
				},
			],
		);
		const byId = new Map(rows.map((row) => [row.workspaceId, row]));
		expect(byId.get("bad")?.activity).toEqual({ unreadable: true });
		expect(byId.get("bad")?.checks).toBe("unreadable");
		expect(byId.get("none")?.activity).toBeNull();
		expect(byId.get("none")?.checks).toBeNull();
		expect(byId.get("none")?.worktree).toBeNull();
	});

	test("gives each workspace its own ports", () => {
		const port = (workspaceId: string, number: number) =>
			({
				port: number,
				workspaceId,
				pid: 1,
				processName: "node",
				terminalId: `t-${workspaceId}`,
				detectedAt: NOW,
				address: "127.0.0.1",
				label: null,
				hostId: "mac",
				hostType: "local-device",
				hostUrl: "http://localhost:1",
			}) as DashboardSidebarPort;
		const rows = derive(
			[workspace("a"), workspace("b")],
			[],
			[port("a", 3001), port("b", 3002)],
		);
		const byId = new Map(rows.map((row) => [row.workspaceId, row]));
		expect(byId.get("a")?.ports.map((p) => p.port)).toEqual([3001]);
		expect(byId.get("b")?.ports.map((p) => p.port)).toEqual([3002]);
	});
});

test("sorts by urgency, then by the most recent agent event", () => {
	const rows = derive(
		[
			workspace("idle", { lastAgentEventAt: NOW }),
			workspace("working-old", {
				agentStatus: "working",
				lastAgentEventAt: NOW - 120_000,
			}),
			workspace("working-new", {
				agentStatus: "working",
				lastAgentEventAt: NOW - 1_000,
			}),
			workspace("review", { agentStatus: "review" }),
			workspace("queued"),
			workspace("stuck", {
				agentStatus: "working",
				lastAgentEventAt: NOW - NO_STEP_AFTER_MS,
			}),
			workspace("failed", { agentStatus: "failed" }),
			workspace("you", { agentStatus: "permission" }),
		],
		[checks("queued", [{ name: "e2e", state: "queued", position: 1 }])],
	);
	expect(rows.map((row) => row.workspaceId)).toEqual([
		"you",
		"failed",
		"stuck",
		"queued",
		"review",
		"working-new",
		"working-old",
		"idle",
	]);
});

test("links the row to the terminal whose agent reported last", () => {
	const [row] = derive([
		workspace("a", {
			seenMarks: {
				terminals: [
					{ terminalId: "old", lastEventAt: NOW - 600_000 },
					{ terminalId: "new", lastEventAt: NOW - 1_000 },
				],
			},
		}),
	]);
	expect(row?.agentTerminalId).toBe("new");
	expect(derive([workspace("b")])[0]?.agentTerminalId).toBeNull();
});

test("open questions sort first and sent answers read as continuing", () => {
	const rows = deriveSessionRows(
		{
			projectId: "crm-test",
			workspaces: [
				workspace("you", { agentStatus: "permission" }),
				workspace("asks", { agentStatus: "failed" }),
				workspace("answered", { agentStatus: "permission" }),
			],
			statuses: new Map(),
			portsByWorkspaceId: new Map(),
			questionCounts: new Map([["asks", 2]]),
			continuing: new Set(["answered"]),
		},
		NOW,
	);
	expect(rows.map((row) => row.workspaceId)).toEqual([
		"you",
		"asks",
		"answered",
	]);
	expect(rows[1]?.waitingOn).toEqual({
		kind: "questions",
		count: 2,
		failed: true,
	});
	expect(rows[2]?.waitingOn).toEqual({ kind: "continuing" });
});

test("a session that fails after its answers were sent shows the failure", () => {
	const rows = deriveSessionRows(
		{
			projectId: "crm-test",
			workspaces: [workspace("answered", { agentStatus: "failed" })],
			statuses: new Map(),
			portsByWorkspaceId: new Map(),
			continuing: new Set(["answered"]),
		},
		NOW,
	);
	expect(rows[0]?.waitingOn).toEqual({ kind: "failed" });
});

function session(
	workspaceId: string,
	value: { plan?: string; needs?: string; role?: string },
): WorkspaceSessionStatus {
	return {
		workspaceId,
		session: {
			unreadable: false,
			value: { ...value, updatedAt: "2026-12-08T20:59:00Z" },
		},
	};
}

describe("what the session needs from Tim", () => {
	test("a reported need makes a quiet session wait on you", () => {
		const [row] = derive(
			[workspace("a", { agentStatus: "review" })],
			[session("a", { needs: "  Kies per team of per gebruiker " })],
		);
		expect(row?.waitingOn).toEqual({
			kind: "you",
			needs: "Kies per team of per gebruiker",
		});
	});

	test("a working agent with a need left over keeps working", () => {
		const [row] = derive(
			[workspace("a", { agentStatus: "working" })],
			[session("a", { needs: "Kies" })],
		);
		expect(row?.waitingOn.kind).toBe("working");
	});

	test("only the role voorman marks the voorman", () => {
		const [voorman, other] = derive(
			[workspace("v"), workspace("o")],
			[session("v", { role: "voorman" }), session("o", { role: "helper" })],
		);
		const isVoorman = (row: typeof voorman) =>
			row?.activity && !row.activity.unreadable && row.activity.isVoorman;
		expect([voorman, other].map(isVoorman).sort()).toEqual([false, true]);
	});
});

describe("stale checks", () => {
	const longAgo = new Date(NOW - STALE_CHECK_AFTER_MS - 60_000).toISOString();
	const recent = new Date(NOW - 60_000).toISOString();

	test("a check running silently for too long is stale and no longer waits on the test server", () => {
		const [row] = derive(
			[workspace("a")],
			[checks("a", [{ name: "e2e", state: "running", since: longAgo }])],
		);
		expect(row?.waitingOn.kind).toBe("stale-check");
		expect(Array.isArray(row?.checks) && row.checks[0]?.stale).toBe(true);
	});

	test("a recent running check is not stale", () => {
		const [row] = derive(
			[workspace("a")],
			[checks("a", [{ name: "e2e", state: "running", since: recent }])],
		);
		expect(row?.waitingOn.kind).toBe("check-running");
	});
});

describe("agents per terminal", () => {
	test("each agent gets its own report, and a later agent does not inherit the workspace status", () => {
		const written = "2026-12-08T20:30:00Z";
		const before = Date.parse(written) - 60_000;
		const after = Date.parse(written) + 60_000;
		const [row] = deriveSessionRows(
			{
				projectId: "crm-test",
				workspaces: [workspace("ws")],
				statuses: new Map([
					[
						"ws",
						{
							workspaceId: "ws",
							session: {
								unreadable: false,
								value: { plan: "Plate", updatedAt: written },
							},
							terminals: [
								{
									version: 1,
									terminalId: "t-ai",
									workspaceId: "ws",
									agent: {
										agentId: "claude",
										launchId: "ai",
										startedAt: after,
									},
									plan: "AI",
									phase: { current: 4, total: null },
									state: "working",
									ref: null,
									step: null,
									needs: null,
									role: null,
									earlier: [],
									updatedAt: written,
								},
							],
						},
					],
				]),
				portsByWorkspaceId: new Map(),
				agents: [
					{
						workspaceId: "ws",
						terminalId: "t-ai",
						agentId: "claude",
						launchId: "ai",
						startedAt: after,
					},
					{
						workspaceId: "ws",
						terminalId: "t-old",
						agentId: "claude",
						startedAt: before,
					},
					{
						workspaceId: "ws",
						terminalId: "t-new",
						agentId: "claude",
						startedAt: after + 1,
					},
				],
			},
			NOW,
		);
		const plans = row?.agentSessions.map((session) => [
			session.terminalId,
			session.number,
			session.activity?.unreadable === false ? session.activity.plan : null,
		]);
		expect(plans).toEqual([
			["t-old", 1, "Plate"],
			["t-ai", 2, "AI"],
			["t-new", 3, null],
		]);
	});
});
