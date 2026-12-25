import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
	fakeHostService,
	runNotifyHookAsync,
} from "./notify-hook-test-helpers";

const CLAUDE_TOOL = { hook_event_name: "PostToolUse", session_id: "s1" };

let home: string;
let reports: string;
let host: ReturnType<typeof fakeHostService>;

beforeEach(() => {
	home = mkdtempSync(path.join(tmpdir(), "notify-hook-reports-"));
	reports = path.join(home, "agent-hook-reports");
	host = fakeHostService(false);
});
afterEach(() => {
	host.stop();
	rmSync(home, { recursive: true, force: true });
});

function send(
	input: Record<string, unknown>,
	envOverrides: Record<string, string> = {},
) {
	return runNotifyHookAsync(input, {
		SUPERSET_AGENT_ID: "claude",
		SUPERSET_HOME_DIR: home,
		SUPERSET_AGENT_LAUNCH_ID: "launch-1",
		SUPERSET_HOST_AGENT_HOOK_URL: host.url,
		...envOverrides,
	});
}

const received = () => host.requests.map(({ json }) => json.eventType);

function writeReport(at: number, end = "end\n") {
	mkdirSync(reports, { recursive: true });
	writeFileSync(
		path.join(reports, "terminal-test"),
		`PostToolUse claude s1 launch-1\n${at}\n${end}`,
	);
}
const nowSeconds = () => Math.floor(Date.now() / 1000);

describe("repeated tool reports", () => {
	it.each([
		"PostToolUse",
		"PostToolUseFailure",
		"post_tool_use",
	])("sends the first of two equal %s reports only", async (eventType) => {
		const event = { hook_event_name: eventType, session_id: "s1" };
		await send(event);
		const repeated = await send(event);
		expect(received()).toEqual([eventType]);
		expect(repeated.exitCode).toBe(0);
		expect(repeated.stderr).not.toContain("dispatched");
	});

	it("recognizes a repeat from an agent that has no launch id", async () => {
		const env = { SUPERSET_AGENT_LAUNCH_ID: "" };
		await send(CLAUDE_TOOL, env);
		await send(CLAUDE_TOOL, env);
		expect(received()).toEqual(["PostToolUse"]);
	});

	it("sends again when the last report is a minute old", async () => {
		writeReport(nowSeconds() - 61);
		await send(CLAUDE_TOOL);
		expect(received()).toEqual(["PostToolUse"]);
	});

	it.each([
		["half written", () => writeReport(nowSeconds(), "")],
		["from a clock that ran ahead", () => writeReport(nowSeconds() + 600)],
	])("sends when the record is %s", async (_name, arrange) => {
		arrange();
		await send(CLAUDE_TOOL);
		expect(received()).toEqual(["PostToolUse"]);
	});

	it.each([
		["session", { session_id: "s2" }, {}],
		["launch", {}, { SUPERSET_AGENT_LAUNCH_ID: "launch-2" }],
		["terminal", {}, { SUPERSET_TERMINAL_ID: "terminal-2" }],
	])("sends the first report of a new %s", async (_name, input, env) => {
		await send(CLAUDE_TOOL);
		await send({ ...CLAUDE_TOOL, ...input }, env);
		expect(received()).toEqual(["PostToolUse", "PostToolUse"]);
	});

	it("sends the tool report that clears a prompt", async () => {
		await send(CLAUDE_TOOL);
		await send({ hook_event_name: "PermissionRequest", session_id: "s1" });
		await send(CLAUDE_TOOL);
		expect(received()).toEqual([
			"PostToolUse",
			"PermissionRequest",
			"PostToolUse",
		]);
	});

	it("sends every prompt with its own text", async () => {
		for (const message of ["Run the tests?", "Push the branch?"]) {
			await send({
				hook_event_name: "PermissionRequest",
				session_id: "s1",
				message,
			});
		}
		expect(host.requests.map(({ json }) => json.preview)).toEqual([
			"Run the tests?",
			"Push the branch?",
		]);
	});

	it("keeps subagents and the main session apart", async () => {
		for (const agent_id of ["child-1", "child-2", undefined, "child-1"]) {
			await send({ ...CLAUDE_TOOL, ...(agent_id ? { agent_id } : {}) });
		}
		expect(
			host.requests.map(
				({ json }) => (json.subagent as { id: string } | undefined)?.id,
			),
		).toEqual(["child-1", "child-2", undefined]);
	});

	it("keeps no record of a report that the host ignored", async () => {
		const ignoring = fakeHostService(true);
		try {
			await send(CLAUDE_TOOL, { SUPERSET_HOST_AGENT_HOOK_URL: ignoring.url });
			await send(CLAUDE_TOOL);
			expect(received()).toEqual(["PostToolUse"]);
		} finally {
			ignoring.stop();
		}
	});

	it("keeps no record of a report that reached no host", async () => {
		await send(CLAUDE_TOOL, {
			SUPERSET_HOST_AGENT_HOOK_URL: "http://127.0.0.1:9",
		});
		expect(existsSync(reports)).toBe(false);
	});

	it("removes the terminal's records when the session ends", async () => {
		await send(CLAUDE_TOOL);
		await send({ ...CLAUDE_TOOL, agent_id: "child-1" });
		await send(CLAUDE_TOOL, { SUPERSET_TERMINAL_ID: "terminal-2" });
		await send({ hook_event_name: "SessionEnd", session_id: "s1" });
		expect(readdirSync(reports)).toEqual(["terminal-2"]);
	});

	it("always sends for a terminal id that is not a safe file name", async () => {
		const env = { SUPERSET_TERMINAL_ID: "../terminal" };
		await send(CLAUDE_TOOL, env);
		await send(CLAUDE_TOOL, env);
		expect(received()).toEqual(["PostToolUse", "PostToolUse"]);
	});
});
