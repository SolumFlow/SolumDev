import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TerminalAgentStore } from "../../terminal-agents/store";
import type { Assignment } from "../store/assignments";
import { listDrafts } from "../store/drafts";
import { openBunPlannerDatabase } from "../store/open-bun-planner-database";
import { migratePlannerDatabase } from "../store/planner-migrations";
import { deliverOrKeepDraft, verifyRecipient } from "./verify-recipient";

const root = mkdtempSync(join(tmpdir(), "planner-recipient-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const T0 = Date.now();

function storeWithAgent(): TerminalAgentStore {
	const store = new TerminalAgentStore();
	store.recordEvent({
		terminalId: "t1",
		workspaceId: "w1",
		eventType: "Start",
		agentId: "claude",
		agentSessionId: "s1",
		launchId: "L1",
		occurredAt: T0,
	});
	return store;
}

const assignment = (
	patch: Partial<Assignment["recipient"]> = {},
): Assignment => {
	const store = storeWithAgent();
	const startedAt = store.getChatOrTerminalAgent("t1")?.startedAt ?? T0;
	return {
		id: "asg_1",
		reservationId: 1,
		projectId: "crm-test",
		planId: "P",
		phaseId: "F3",
		kind: "resume",
		goal: "g",
		workspaceId: "w1",
		allowedFiles: [],
		tests: [],
		timeLimitMs: 1,
		stopCondition: "s",
		recipient: {
			workspaceId: "w1",
			terminalId: "t1",
			agentId: "claude",
			launchId: "L1",
			agentSessionId: "s1",
			startedAt,
			...patch,
		},
		createdAt: 0,
		registeredAt: 0,
		registrations: 1,
	};
};

const target = {
	projectId: "crm-test",
	workspaceId: "w1",
	assignmentId: "asg_1",
};

describe("verify recipient", () => {
	test("project, workspace, assignment and session together pass", () => {
		expect(verifyRecipient(storeWithAgent(), assignment(), target)).toEqual({
			ok: true,
		});
	});

	test("a new agent in the same terminal, workspace and agent id gets nothing", () => {
		const store = storeWithAgent();
		store.recordEvent({
			terminalId: "t1",
			workspaceId: "w1",
			eventType: "Start",
			agentId: "claude",
			agentSessionId: "s2",
			launchId: "L2",
			occurredAt: T0 + 60_000,
		});
		expect(verifyRecipient(store, assignment(), target)).toEqual({
			ok: false,
			problem: "recipient-changed",
		});
	});

	test("both ids are required", () => {
		expect(
			verifyRecipient(storeWithAgent(), assignment({ launchId: "" }), target),
		).toEqual({ ok: false, problem: "recipient-unknown" });
	});

	test("another project or workspace with the same ids is refused", () => {
		expect(
			verifyRecipient(storeWithAgent(), assignment(), {
				...target,
				projectId: "other",
			}),
		).toEqual({ ok: false, problem: "wrong-project" });
		expect(
			verifyRecipient(storeWithAgent(), assignment(), {
				...target,
				workspaceId: "w2",
			}),
		).toEqual({ ok: false, problem: "wrong-workspace" });
	});

	test("a vanished recipient keeps the message as a draft", async () => {
		const db = await openBunPlannerDatabase(join(root, "drafts", "planner.db"));
		migratePlannerDatabase(db, 0);
		const store = storeWithAgent();
		store.recordEvent({
			terminalId: "t1",
			workspaceId: "w1",
			eventType: "exit",
			occurredAt: T0 + 1,
		});
		let sent = false;
		const check = await deliverOrKeepDraft({
			db,
			store,
			assignment: assignment(),
			target,
			kind: "resume",
			body: "continue phase F3",
			now: 5,
			send: async () => {
				sent = true;
			},
		});
		expect([check.ok, sent]).toEqual([false, false]);
		expect(listDrafts(db).map((d) => [d.reason, d.body])).toEqual([
			["recipient-gone", "continue phase F3"],
		]);
		db.close();
	});
});
