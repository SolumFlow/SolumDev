import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { withLocalHostService } from "../../../lib/host/test-helpers";
import command from "./command";

let publishImpl: (input: unknown) => Promise<unknown> = async () => ({
	id: "r-1",
	replaced: false,
	notified: true,
});
const publish = mock((input: unknown) => publishImpl(input));
withLocalHostService("org-1", { "sessionReports.publish": publish as never });

const ENV_KEYS = ["SUPERSET_WORKSPACE_ID", "SUPERSET_TERMINAL_ID"] as const;
const saved = ENV_KEYS.map((key) => process.env[key]);
let dir = "";

const report = { key: "morning-2026-03-10", title: "Morning report" };

async function file(content: string): Promise<string> {
	const path = join(dir, "report.json");
	await writeFile(path, content);
	return path;
}

type Output = { message?: string; data?: unknown };

async function invoke(options: Record<string, unknown>): Promise<Output> {
	return (await command.run({
		ctx: { config: { organizationId: "org-1" }, bearer: "bearer" } as never,
		args: {} as never,
		options: options as never,
		signal: new AbortController().signal,
	})) as Output;
}

beforeEach(async () => {
	publish.mockClear();
	publishImpl = async () => ({ id: "r-1", replaced: false, notified: true });
	dir = await mkdtemp(join(tmpdir(), "reports-publish-"));
	process.env.SUPERSET_WORKSPACE_ID = "ws-env";
	process.env.SUPERSET_TERMINAL_ID = "term-env";
});

afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
	ENV_KEYS.forEach((key, i) => {
		if (saved[i] === undefined) delete process.env[key];
		else process.env[key] = saved[i];
	});
});

describe("reports publish", () => {
	test("publishes for the calling terminal, or as the foreman, and says when it replaced one", async () => {
		const result = await invoke({ file: await file(JSON.stringify(report)) });
		expect(publish).toHaveBeenLastCalledWith({
			workspaceId: "ws-env",
			terminalId: "term-env",
			report,
		});
		expect(result.message).toBe("Report r-1 is in For you.");
		publishImpl = async () => ({ id: "r-1", replaced: true, notified: false });
		const again = await invoke({
			file: await file(JSON.stringify(report)),
			createdBy: "voorman",
		});
		expect(publish).toHaveBeenLastCalledWith({
			workspaceId: "ws-env",
			terminalId: "term-env",
			createdBy: "voorman",
			report,
		});
		expect(again.message).toBe("Report r-1 is updated in For you.");
	});

	test("refuses JSON that is not one object", async () => {
		await expect(invoke({ file: await file("{nope") })).rejects.toThrow(
			"not valid JSON",
		);
		await expect(invoke({ file: await file("[]") })).rejects.toThrow(
			"one JSON object",
		);
		expect(publish).not.toHaveBeenCalled();
	});

	test("names a host that is too old", async () => {
		publishImpl = async () => {
			throw new Error('No procedure found on path "sessionReports.publish"');
		};
		await expect(
			invoke({ file: await file(JSON.stringify(report)) }),
		).rejects.toThrow("too old for `paradev reports publish`");
	});

	test("needs a session outside a Paradev terminal", async () => {
		delete process.env.SUPERSET_TERMINAL_ID;
		await expect(
			invoke({ file: await file(JSON.stringify(report)) }),
		).rejects.toThrow("No session to send the answer to");
	});
});
