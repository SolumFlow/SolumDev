import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { getTemplatePath } from "./config";
import { NOTIFY_SCRIPT_MARKER } from "./notify-hook";
import { APP_HOME_DIR_NAME } from "./paths";

export function readNotifyHookTemplate(): string {
	return readFileSync(getTemplatePath("notify-hook.template.sh"), "utf-8");
}

// The script scans ${SUPERSET_HOME_DIR:-$HOME/.superset}/host/*/manifest.json
// at call time. Tests must never resolve the developer's real manifests (this
// test process can itself run inside a Superset terminal), so the default env
// points at an empty home.
const emptyHome = mkdtempSync(path.join(tmpdir(), "notify-hook-empty-home-"));

export function renderNotifyHookScript(): string {
	return readNotifyHookTemplate()
		.replaceAll("{{MARKER}}", NOTIFY_SCRIPT_MARKER)
		.replaceAll("{{APP_HOME_DIR_NAME}}", APP_HOME_DIR_NAME);
}

const ambientEnvWithoutSuperset = Object.fromEntries(
	Object.entries(process.env).filter(
		([key]) => !key.startsWith("SUPERSET_") && !key.startsWith("PARADEV_"),
	),
);

export function hookEnv(envOverrides: Record<string, string>) {
	return {
		...ambientEnvWithoutSuperset,
		SUPERSET_AGENT_ID: "grok",
		SUPERSET_DEBUG_HOOKS: "1",
		SUPERSET_TERMINAL_ID: "terminal-test",
		SUPERSET_HOME_DIR: emptyHome,
		...envOverrides,
	};
}

export function runNotifyHook(
	input: Record<string, unknown>,
	envOverrides: Record<string, string> = {},
) {
	return Bun.spawnSync({
		cmd: ["bash", "-c", renderNotifyHookScript()],
		env: hookEnv(envOverrides),
		stdin: Buffer.from(JSON.stringify(input)),
		stdout: "pipe",
		stderr: "pipe",
	});
}

/**
 * Async variant for tests that stand up an in-process Bun.serve fake
 * host-service: spawnSync would block the event loop and deadlock the
 * hook's curl against that server.
 */
export async function runNotifyHookAsync(
	input: Record<string, unknown>,
	envOverrides: Record<string, string> = {},
	script = renderNotifyHookScript(),
) {
	const proc = Bun.spawn({
		cmd: ["bash", "-c", script],
		env: hookEnv(envOverrides),
		stdin: Buffer.from(JSON.stringify(input)),
		stdout: "pipe",
		stderr: "pipe",
	});
	const [exitCode, stderr] = await Promise.all([
		proc.exited,
		new Response(proc.stderr).text(),
	]);
	return { exitCode, stderr };
}

/** Fake host-service answering notifications.hook like the real router. */
export function fakeHostService(ignored: boolean) {
	const requests: Array<{ json: Record<string, unknown> }> = [];
	const server = Bun.serve({
		hostname: "127.0.0.1",
		port: 0,
		fetch: async (req) => {
			requests.push((await req.json()) as (typeof requests)[number]);
			return Response.json({
				result: { data: { json: { success: true, ignored } } },
			});
		},
	});
	return {
		requests,
		url: `http://127.0.0.1:${server.port}`,
		stop: () => server.stop(true),
	};
}

export function writeHookManifest(
	home: string,
	orgId: string,
	endpoint: string,
) {
	const dir = path.join(home, "host", orgId);
	mkdirSync(dir, { recursive: true });
	writeFileSync(
		path.join(dir, "manifest.json"),
		JSON.stringify({
			pid: 1,
			endpoint,
			authToken: "test-token",
			startedAt: 0,
			organizationId: orgId,
		}),
	);
}
