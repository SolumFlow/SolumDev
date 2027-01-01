import { afterEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { issueAttributionToken } from "../../src/terminal-agents/attribution-token";
import { createBasicScenario } from "../helpers/scenarios";
import { seedTerminalSession } from "../helpers/seed";

const cleanups: (() => unknown)[] = [];
afterEach(async () => {
	for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

const LAYOUT = {
	question: "Is this layout good to build? https://example.test/page/layout",
	header: "Mock-up",
	multiSelect: false,
	options: [
		{ label: "Build it (Recommended)", description: "The session starts." },
		{ label: "Change it", description: "The session asks what to change." },
	],
};

type Questions = (typeof LAYOUT)[];

/** The message Claude Code 2.1 gives a PermissionRequest hook. */
function opened(questions: Questions = [LAYOUT]) {
	return {
		session_id: "8d0f6a4e-0000-4000-8000-000000000001",
		transcript_path: "/home/user/.claude/projects/app/session.jsonl",
		cwd: "/home/user/app",
		permission_mode: "auto",
		hook_event_name: "PermissionRequest",
		tool_name: "AskUserQuestion",
		tool_input: { questions },
	};
}

function answered(
	answers: Record<string, string>,
	questions: Questions = [LAYOUT],
) {
	return {
		...opened(questions),
		hook_event_name: "PostToolUse",
		tool_input: { questions, answers },
		tool_response: { questions, answers },
		tool_use_id: "toolu_01",
	};
}

async function setup() {
	const { host, workspaceId, dispose } = await createBasicScenario();
	cleanups.push(dispose);
	const terminal = async () => {
		const { id: terminalId } = seedTerminalSession(host, {
			id: randomUUID(),
			originWorkspaceId: workspaceId,
		});
		const sessionId = `session-${terminalId}`;
		const event = (eventType: string, from = sessionId) =>
			host.trpc.notifications.hook.mutate({
				terminalId,
				eventType,
				agent: { agentId: "claude", sessionId: from },
			});
		await event("SessionStart");
		const post = (
			step: string,
			body: object,
			{
				token = issueAttributionToken(terminalId),
				signal,
			}: {
				token?: string;
				signal?: AbortSignal;
			} = {},
		) => {
			const text = JSON.stringify({ ...body, session_id: sessionId });
			return host.fetch(
				new Request(`http://host.test/hooks/mock-up-question/${step}`, {
					method: "POST",
					headers: {
						"content-length": String(Buffer.byteLength(text)),
						"x-superset-terminal-id": terminalId,
						"x-superset-attribution-token": token,
					},
					body: text,
					signal,
				}),
			);
		};
		return { terminalId, event, post };
	};
	const read = () => host.trpc.sessionQuestions.list.query();
	const list = async () => (await read()).sets;
	/** Resolves once the app shows that a hook waits for the answer. */
	const attended = async () => {
		for (;;) {
			const [set] = await list();
			if (set?.dialog === "waiting") return set;
			await Bun.sleep(5);
		}
	};
	return { host, terminal, read, list, attended };
}

describe("a mock-up question of a session", () => {
	test("shows in the list until the user answers in the session", async () => {
		const { terminal, read, list } = await setup();
		const { terminalId, post } = await terminal();
		expect((await post("open", opened())).status).toBe(200);
		expect(await list()).toMatchObject([
			{
				terminalId,
				source: "dialog",
				sessionActive: true,
				dialog: "session-only",
				questions: [
					{
						header: "Mock-up",
						options: [
							{ label: "Build it", recommended: true },
							{ label: "Change it" },
						],
					},
				],
			},
		]);

		await post(
			"answered",
			answered({ [LAYOUT.question]: "Build it (Recommended)" }),
		);
		expect(await read()).toMatchObject({
			sets: [],
			justAnswered: [{ terminalId, answers: ["Build it"] }],
		});
		expect((await post("wait", opened())).status).toBe(410);
	});

	test("an answer in the app goes to the waiting hook with the original texts", async () => {
		const { host, terminal, list, attended } = await setup();
		const { post } = await terminal();
		const second = { ...LAYOUT, header: "Colour", question: 'Which "blue"?' };
		const window = opened([LAYOUT, second]);
		await post("open", window);
		const waiting = post("wait", window);
		const set = await attended();

		expect(
			await host.trpc.sessionQuestions.answer.mutate({
				id: set.id,
				answers: ["Build it", 'My own "text"\nwith \\ in it'],
			}),
		).toEqual({ status: "sent" });
		const response = await waiting;
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			hookSpecificOutput: {
				hookEventName: "PermissionRequest",
				decision: {
					behavior: "allow",
					updatedInput: {
						questions: [LAYOUT, second],
						answers: {
							[LAYOUT.question]: "Build it (Recommended)",
							[second.question]: 'My own "text"\nwith \\ in it',
						},
					},
				},
			},
		});
		expect(await list()).toEqual([]);
	});

	test("the first answer wins when the session answers before the app", async () => {
		const { host, terminal, attended } = await setup();
		const { post } = await terminal();
		await post("open", opened());
		const waiting = post("wait", opened());
		const set = await attended();
		await post("answered", answered({ [LAYOUT.question]: "Change it" }));
		expect((await waiting).status).toBe(204);
		await expect(
			host.trpc.sessionQuestions.answer.mutate({
				id: set.id,
				answers: ["Build it"],
			}),
		).rejects.toThrow("already answered");
	});

	test("without a waiting hook an answer is kept, not sent", async () => {
		const { host, terminal, list } = await setup();
		const { post } = await terminal();
		await post("open", opened());
		const [set] = await list();
		expect(
			await host.trpc.sessionQuestions.answer.mutate({
				id: set?.id ?? "",
				answers: ["Build it"],
			}),
		).toMatchObject({ status: "session-only" });
		expect(await list()).toMatchObject([{ draft: ["Build it"] }]);
	});

	test("a new message or the end of the session closes it, another tool does not", async () => {
		const { terminal, list } = await setup();
		for (const closing of ["UserPromptSubmit", "Stop", "SessionEnd"]) {
			const { event, post } = await terminal();
			await post("open", opened());
			await event("PostToolUse");
			expect(await list()).toHaveLength(1);
			await event(closing);
			for (let tries = 0; tries < 50 && (await list()).length > 0; tries++) {
				await Bun.sleep(5);
			}
			expect(await list()).toEqual([]);
		}
	});

	test("a second Claude started in the same terminal leaves the window open", async () => {
		const { host, terminal, list, attended } = await setup();
		const { event, post } = await terminal();
		await post("open", opened());
		const waiting = post("wait", opened());
		const { id } = await attended();
		for (const step of [
			"SessionStart",
			"UserPromptSubmit",
			"Stop",
			"SessionEnd",
		])
			await event(step, "session-of-a-command");
		expect(await list()).toMatchObject([
			{ id, dialog: "waiting", sessionActive: true },
		]);
		expect(
			await host.trpc.sessionQuestions.answer.mutate({
				id,
				answers: ["Build it"],
			}),
		).toEqual({ status: "sent" });
		expect((await waiting).status).toBe(200);
	});

	test("a question with several answers can only be answered in the session", async () => {
		const { terminal, list } = await setup();
		const { post } = await terminal();
		const window = opened([{ ...LAYOUT, multiSelect: true }]);
		await post("open", window);
		expect((await post("wait", window)).status).toBe(410);
		expect(await list()).toMatchObject([{ dialog: "session-only" }]);
	});

	test("a dismissed window stays until the next message", async () => {
		const { terminal, list } = await setup();
		const { event, post } = await terminal();
		await post("open", opened());
		await post("dismissed", opened());
		expect(await list()).toMatchObject([{ dialog: "dismissed" }]);
		await event("UserPromptSubmit");
		expect(await list()).toEqual([]);
	});

	test("two sessions of one workspace do not close each other's question", async () => {
		const { terminal, list } = await setup();
		const [first, second] = [await terminal(), await terminal()];
		await first.post("open", opened());
		await second.post("open", opened());
		await first.event("Stop");
		expect(await list()).toMatchObject([{ terminalId: second.terminalId }]);
	});

	test("the same question asked again replaces the earlier one", async () => {
		const { terminal, list } = await setup();
		const { post } = await terminal();
		await post("open", opened());
		await post("open", opened());
		expect(await list()).toHaveLength(1);
	});

	test("long texts are cut in the list and whole in the answer", async () => {
		const { host, terminal, attended } = await setup();
		const { post } = await terminal();
		const long = {
			...LAYOUT,
			question: `${"word ".repeat(210)}https://example.test/page/late`,
			options: [
				{ label: `${"label ".repeat(30)}end`, description: "why ".repeat(100) },
				{ label: "Change it", description: "" },
			],
		};
		await post("open", opened([long]));
		const waiting = post("wait", opened([long]));
		const set = await attended();
		const [question] = set.questions;
		expect(question?.question.length).toBeLessThanOrEqual(1000);
		expect(question?.link?.url).toBe("https://example.test/page/late");
		const label = question?.options[0]?.label ?? "";
		expect(label.length).toBeLessThanOrEqual(100);
		await host.trpc.sessionQuestions.answer.mutate({
			id: set.id,
			answers: [label],
		});
		const output = (await (await waiting).json()) as {
			hookSpecificOutput: {
				decision: { updatedInput: { answers: Record<string, string> } };
			};
		};
		expect(output.hookSpecificOutput.decision.updatedInput.answers).toEqual({
			[long.question]: long.options[0]?.label ?? "",
		});
	});

	test("ignores an ordinary question and refuses a foreign token", async () => {
		const { terminal, list } = await setup();
		const { post } = await terminal();
		const other = await terminal();
		const ordinary = opened([{ ...LAYOUT, header: "Colour" }]);
		expect((await post("open", ordinary)).status).toBe(204);
		const foreign = { token: issueAttributionToken(other.terminalId) };
		expect((await post("open", opened(), foreign)).status).toBe(401);
		const huge = opened([{ ...LAYOUT, question: "x".repeat(70_000) }]);
		expect((await post("open", huge)).status).toBe(413);
		expect(await list()).toEqual([]);
	});
});
