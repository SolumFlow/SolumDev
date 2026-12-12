import { describe, expect, test } from "bun:test";
import type {
	SessionRow,
	TerminalReport,
} from "../../../SessionsPane/utils/deriveSessionRows";
import { buildForYouModel, type PlanInput } from "../buildForYouModel";
import {
	type LiveAgent,
	planRecipients,
	voormanRecipient,
} from "./planRecipients";

function row(
	workspaceId: string,
	plan: string | null,
	extra: {
		isVoorman?: boolean;
		phase?: number;
		terminals?: TerminalReport[];
	} = {},
): SessionRow {
	return {
		workspaceId,
		name: workspaceId,
		branch: workspaceId,
		agentStatus: "idle",
		lastAgentEventAt: null,
		agentTerminalId: `t-${workspaceId}`,
		terminals: extra.terminals ?? [],
		agentSessions: [],
		waitingOn: { kind: "idle" },
		activity: {
			unreadable: false,
			plan,
			phase: extra.phase ? { current: extra.phase, total: 21 } : null,
			step: null,
			needs: plan === "ai" ? "sleutel voor AI" : null,
			isVoorman: extra.isVoorman ?? false,
			updatedAt: "2026-12-11T10:00:00Z",
			staleForMs: null,
		},
		checks: null,
		worktree: null,
		ports: [],
	};
}

const WRITTEN_AT = Date.parse("2026-12-11T10:00:00Z");

function report(
	terminalId: string,
	startedAt: number,
	fields: Partial<TerminalReport> = {},
): TerminalReport {
	return {
		version: 1,
		terminalId,
		workspaceId: "w",
		agent: { agentId: "claude", startedAt },
		plan: null,
		phase: null,
		state: null,
		ref: null,
		step: null,
		needs: null,
		role: null,
		earlier: [],
		updatedAt: "2026-12-11T10:00:00Z",
		...fields,
	};
}

const agent = (
	workspaceId: string,
	terminalId = `t-${workspaceId}`,
	startedAt = 1,
): LiveAgent => ({ workspaceId, terminalId, agentId: "claude", startedAt });

const plate: PlanInput = {
	key: "plate",
	title: "Plate",
	description: null,
	status: "in-progress",
	created: null,
	updated: null,
	phases: [{ n: 13, title: "Opmerkingen", status: "pending" }],
	sessions: [{ workspaceId: "w-plate", name: "w-plate", statusFile: true }],
	workspaces: [
		{ workspaceId: "w-ai", name: "AI", mergedIntoBase: false, link: "files" },
	],
};

function modelOf(input: PlanInput) {
	const [model] = buildForYouModel([input], [], []).plans;
	if (!model) throw new Error("no plan");
	return model;
}

describe("planRecipients", () => {
	test("a session of another plan is never a recipient, in either order", () => {
		const rows = [
			row("w-ai", "ai", { phase: 4 }),
			row("w-plate", "plate", { phase: 13 }),
		];
		const agents = [agent("w-ai"), agent("w-plate")];
		for (const order of [rows, [...rows].reverse()]) {
			const result = planRecipients(modelOf(plate), order, agents);
			expect(result.sessions.map((item) => item.workspaceId)).toEqual([
				"w-plate",
			]);
			expect(result.defaultTerminalId).toBe("t-w-plate");
			expect(result.sessions[0]?.phase).toBe(13);
		}
	});

	test("two agents in one workspace are two recipients and neither is chosen for you", () => {
		const result = planRecipients(
			modelOf(plate),
			[row("w-plate", "plate")],
			[agent("w-plate", "t-2", 20), agent("w-plate", "t-1", 10)],
		);
		expect(
			result.sessions.map((item) => [item.terminalId, item.terminalNumber]),
		).toEqual([
			["t-1", 1],
			["t-2", 2],
		]);
		expect(result.defaultTerminalId).toBeNull();
	});

	test("a session that names no plan may be picked, but is not chosen for you", () => {
		const result = planRecipients(
			modelOf(plate),
			[row("w-free", null)],
			[agent("w-free")],
		);
		expect(result.sessions.map((item) => item.confirmed)).toEqual([false]);
		expect(result.defaultTerminalId).toBeNull();
	});

	test("an agent that started after the workspace status was written is not its session", () => {
		const result = planRecipients(
			modelOf(plate),
			[row("w-plate", "plate")],
			[agent("w-plate", "t-new", WRITTEN_AT + 60_000)],
		);
		expect(result.sessions.map((item) => item.confirmed)).toEqual([false]);
		expect(result.defaultTerminalId).toBeNull();
	});

	test("two terminals of one workspace on two plans: each only gets its own plan", () => {
		const both = row("w-both", null, {
			terminals: [
				report("t-plate", 10, { plan: "plate", phase: { current: 13 } }),
				report("t-ai", 20, { plan: "ai" }),
			],
		});
		const model = modelOf({
			...plate,
			sessions: [
				{
					workspaceId: "w-both",
					name: "w-both",
					terminals: [
						{
							terminalId: "t-plate",
							agent: { agentId: "claude", startedAt: 10 },
							phase: 13,
						},
					],
				},
			],
		});
		const result = planRecipients(
			model,
			[both],
			[agent("w-both", "t-plate", 10), agent("w-both", "t-ai", 20)],
		);
		expect(
			result.sessions.map((item) => [
				item.terminalId,
				item.confirmed,
				item.phase,
			]),
		).toEqual([["t-plate", true, 13]]);
		expect(result.defaultTerminalId).toBe("t-plate");
	});

	test("a terminal status from an earlier agent start speaks for nobody", () => {
		const model = modelOf({
			...plate,
			sessions: [
				{
					workspaceId: "w-plate",
					name: "w-plate",
					terminals: [
						{
							terminalId: "t-1",
							agent: { agentId: "claude", startedAt: 10 },
							phase: 13,
						},
					],
				},
			],
		});
		const result = planRecipients(
			model,
			[
				row("w-plate", null, {
					terminals: [report("t-1", 10, { plan: "plate" })],
				}),
			],
			[agent("w-plate", "t-1", 99)],
		);
		expect(result.sessions.map((item) => item.confirmed)).toEqual([false]);
	});

	test("the voorman and a workspace without a living agent are left out", () => {
		const result = planRecipients(
			modelOf(plate),
			[row("w-voorman", null, { isVoorman: true }), row("w-plate", "plate")],
			[agent("w-voorman")],
		);
		expect(result.sessions).toEqual([]);
		expect(result.defaultTerminalId).toBeNull();
	});
});

describe("voormanRecipient", () => {
	test("is the voorman's own terminal, with its agent start", () => {
		const voorman = row("w-voorman", null, { isVoorman: true });
		expect(
			voormanRecipient(voorman, [
				agent("w-voorman", "t-other", 5),
				agent("w-voorman"),
			])?.terminalId,
		).toBe("t-w-voorman");
		expect(voormanRecipient(voorman, [])).toBeNull();
	});

	test("an agent started after the voorman last reported is not the voorman", () => {
		const voorman = row("w-voorman", null, { isVoorman: true });
		expect(
			voormanRecipient(voorman, [
				agent("w-voorman", "t-w-voorman", WRITTEN_AT + 60_000),
			]),
		).toBeNull();
	});

	test("the terminal whose own status says voorman wins", () => {
		const voorman = row("w-voorman", null, {
			isVoorman: true,
			terminals: [report("t-2", WRITTEN_AT + 60_000, { role: "voorman" })],
		});
		expect(
			voormanRecipient(voorman, [
				agent("w-voorman"),
				agent("w-voorman", "t-2", WRITTEN_AT + 60_000),
			])?.terminalId,
		).toBe("t-2");
	});
});
