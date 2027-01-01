import { afterEach, describe, expect, it } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { getMockUpQuestionScriptContent } from "./mock-up-question-hook";
import { hookEnv, writeHookManifest } from "./notify-hook-test-helpers";

const cleanups: (() => unknown)[] = [];
afterEach(() => {
	for (const cleanup of cleanups.splice(0)) cleanup();
});

const OUTPUT = '{"hookSpecificOutput":{"hookEventName":"PermissionRequest"}}';

function input(
	event: "PermissionRequest" | "PostToolUse",
	{ header = "Mock-up", own = {} }: { header?: string; own?: object } = {},
) {
	return {
		session_id: "8d0f6a4e-0000-4000-8000-000000000001",
		...own,
		hook_event_name: event,
		tool_name: "AskUserQuestion",
		tool_input: { questions: [{ question: 'Is "this" good?', header }] },
	};
}

/** Answers each step with the next status of its list, and keeps the last one. */
function fakeHost(statuses: Record<string, number[]>) {
	const requests: { step: string; token: string | null; body: unknown }[] = [];
	const server = Bun.serve({
		hostname: "127.0.0.1",
		port: 0,
		fetch: async (request) => {
			const step = new URL(request.url).pathname.split("/").at(-1) ?? "";
			requests.push({
				step,
				token: request.headers.get("x-superset-attribution-token"),
				body: await request.json(),
			});
			const left = statuses[step] ?? [404];
			const status = (left.length > 1 ? left.shift() : left[0]) ?? 404;
			if (status === 0) return new Promise<Response>(() => {});
			return new Response(status === 200 ? OUTPUT : null, { status });
		},
	});
	cleanups.push(() => server.stop(true));
	return { requests, url: `http://127.0.0.1:${server.port}` };
}

function start(body: unknown, env: Record<string, string>) {
	const script = Bun.spawn({
		cmd: ["bash", "-c", getMockUpQuestionScriptContent()],
		env: hookEnv({
			SUPERSET_AGENT_ID: "claude",
			SUPERSET_ACCOUNT_ATTRIBUTION_TOKEN: "token-of-terminal",
			SUPERSET_MOCK_UP_RETRY_SECONDS: "0.01",
			SUPERSET_MOCK_UP_RETRY_LIMIT: "3",
			...env,
		}),
		stdin: Buffer.from(JSON.stringify(body)),
		stdout: "pipe",
	});
	cleanups.push(() => script.kill("SIGKILL"));
	return script;
}

async function outputOf(script: ReturnType<typeof start>): Promise<string> {
	const output = await new Response(script.stdout).text();
	expect(await script.exited).toBe(0);
	return output;
}

const hookUrl = (url: string) => ({
	SUPERSET_HOST_AGENT_HOOK_URL: `${url}/trpc/notifications.hook`,
});

describe("mock-up question hook", () => {
	it("waits until the host has an answer and prints it", async () => {
		const host = fakeHost({ open: [200], wait: [204, 503, 200] });
		const body = input("PermissionRequest");
		expect(await outputOf(start(body, hookUrl(host.url)))).toBe(OUTPUT);
		expect(host.requests).toEqual(
			["open", "wait", "wait", "wait"].map((step) => ({
				step,
				token: "token-of-terminal",
				body,
			})),
		);
	});

	it("stops without output when the window was answered elsewhere", async () => {
		const host = fakeHost({ open: [200], wait: [410] });
		expect(
			await outputOf(start(input("PermissionRequest"), hookUrl(host.url))),
		).toBe("");
	});

	it("tells the host when Claude stops it, as it does on Esc", async () => {
		const host = fakeHost({ open: [200], wait: [0], dismissed: [204] });
		const script = start(input("PermissionRequest"), hookUrl(host.url));
		while (!host.requests.some(({ step }) => step === "wait")) {
			await Bun.sleep(5);
		}
		script.kill("SIGTERM");
		expect(await outputOf(script)).toBe("");
		expect(host.requests.at(-1)?.step).toBe("dismissed");
	});

	it("stops in silence before Claude would stop it", async () => {
		const host = fakeHost({ open: [200], wait: [204], dismissed: [204] });
		const env = { ...hookUrl(host.url), SUPERSET_MOCK_UP_MAX_SECONDS: "0" };
		expect(await outputOf(start(input("PermissionRequest"), env))).toBe("");
		expect(host.requests).toEqual([]);
	});

	it("reports the answer given in the session", async () => {
		const host = fakeHost({ answered: [204] });
		const body = {
			...input("PostToolUse"),
			tool_response: { answers: { 'Is "this" good?': "Yes" } },
		};
		expect(await outputOf(start(body, hookUrl(host.url)))).toBe("");
		expect(host.requests).toMatchObject([{ step: "answered", body }]);
	});

	it("finds the host that owns the terminal in the manifests", async () => {
		const home = mkdtempSync(path.join(tmpdir(), "mock-up-question-"));
		cleanups.push(() => rmSync(home, { recursive: true }));
		const other = fakeHost({ open: [401] });
		const owner = fakeHost({ open: [200], wait: [200] });
		writeHookManifest(home, "a-org", other.url);
		writeHookManifest(home, "b-org", owner.url);
		const env = { ...hookUrl("http://127.0.0.1:1"), SUPERSET_HOME_DIR: home };
		expect(await outputOf(start(input("PermissionRequest"), env))).toBe(OUTPUT);
		expect(owner.requests.map(({ step }) => step)).toEqual(["open", "wait"]);
	});

	it("passes over another program on the address of a stopped host", async () => {
		const home = mkdtempSync(path.join(tmpdir(), "mock-up-question-"));
		cleanups.push(() => rmSync(home, { recursive: true }));
		const stranger = Bun.serve({
			hostname: "127.0.0.1",
			port: 0,
			fetch: () => new Response("<html>hello</html>"),
		});
		cleanups.push(() => stranger.stop(true));
		const owner = fakeHost({ open: [200], wait: [200] });
		writeHookManifest(home, "a-org", owner.url);
		const env = {
			...hookUrl(`http://127.0.0.1:${stranger.port}`),
			SUPERSET_HOME_DIR: home,
		};
		expect(await outputOf(start(input("PermissionRequest"), env))).toBe(OUTPUT);
	});

	it("stops when Claude is gone", async () => {
		const host = fakeHost({ open: [200], wait: [204] });
		const claude = Bun.spawn({
			cmd: ["bash", "-c", '(bash -c "$SCRIPT"; echo hook-ended) & sleep 0.3'],
			env: hookEnv({
				...hookUrl(host.url),
				SUPERSET_AGENT_ID: "claude",
				SUPERSET_ACCOUNT_ATTRIBUTION_TOKEN: "token-of-terminal",
				SCRIPT: getMockUpQuestionScriptContent(),
			}),
			stdin: Buffer.from(JSON.stringify(input("PermissionRequest"))),
			stdout: "pipe",
		});
		expect(await new Response(claude.stdout).text()).toBe("hook-ended\n");
	});

	it("stays silent for anything but a mock-up of the session itself", async () => {
		const host = fakeHost({ open: [200], wait: [200] });
		const env = hookUrl(host.url);
		const mockUp = input("PermissionRequest");
		const cases: [unknown, Record<string, string>][] = [
			[input("PermissionRequest", { header: "Colour" }), env],
			[input("PermissionRequest", { own: { agent_id: "child" } }), env],
			[mockUp, { ...env, SUPERSET_TERMINAL_ID: "" }],
			[mockUp, { ...env, SUPERSET_ACCOUNT_ATTRIBUTION_TOKEN: "" }],
			[mockUp, { ...env, SUPERSET_AGENT_ID: "cursor-agent" }],
		];
		for (const [body, caseEnv] of cases) {
			expect(await outputOf(start(body, caseEnv))).toBe("");
		}
		expect(host.requests).toEqual([]);
	});
});
