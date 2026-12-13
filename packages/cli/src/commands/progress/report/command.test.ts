import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import { withLocalHostService } from "../../../lib/host/test-helpers";
import command from "./command";

const report = mock(async (input: unknown) => ({
	progress: input,
	agentKnown: true,
}));
const clear = mock(async () => ({ cleared: true }));
withLocalHostService("org-1", {
	"sessionProgress.report": report as never,
	"sessionProgress.clear": clear as never,
});

const ENV_KEYS = ["SUPERSET_WORKSPACE_ID", "SUPERSET_TERMINAL_ID"] as const;
const saved = ENV_KEYS.map((key) => process.env[key]);

async function invoke(options: Record<string, unknown>) {
	return (await command.run({
		ctx: { config: { organizationId: "org-1" }, bearer: "bearer" } as never,
		args: {} as never,
		options: options as never,
		signal: new AbortController().signal,
	})) as { message?: string };
}

beforeEach(() => {
	report.mockClear();
	clear.mockClear();
	process.env.SUPERSET_WORKSPACE_ID = "ws-env";
	process.env.SUPERSET_TERMINAL_ID = "term-env";
});

afterEach(() => {
	ENV_KEYS.forEach((key, i) => {
		if (saved[i] === undefined) delete process.env[key];
		else process.env[key] = saved[i];
	});
});

describe("progress report", () => {
	test("sends only the given fields, for the calling terminal", async () => {
		await invoke({
			plan: "plate",
			phase: "6/21",
			phaseName: "Field preset",
			state: "waiting-for-merge",
			refKind: "pr",
			ref: "531",
			repo: "SolumFlow/solumflow-platform",
		});
		expect(report.mock.calls[0]?.[0]).toEqual({
			workspaceId: "ws-env",
			terminalId: "term-env",
			plan: "plate",
			phase: { current: 6, total: 21, name: "Field preset" },
			state: "waiting-for-merge",
			ref: { kind: "pr", id: "531", repo: "SolumFlow/solumflow-platform" },
		});
	});

	test("an empty value clears the field", async () => {
		await invoke({ needs: "", ref: "" });
		expect(report.mock.calls[0]?.[0]).toEqual({
			workspaceId: "ws-env",
			terminalId: "term-env",
			needs: "",
			ref: null,
		});
	});

	test("rejects a phase that is not a number", async () => {
		await expect(invoke({ phase: "six" })).rejects.toThrow("Not a phase");
	});

	test("warns when another living session already claims the phase", async () => {
		report.mockImplementationOnce(async (input: unknown) => ({
			progress: input,
			agentKnown: true,
			othersOnPhase: [
				{
					workspaceName: "SOL-3079 basis-preset",
					terminalId: "t-old",
					step: "Uploader bouwen",
					updatedAt: "2026-12-13T17:50:00Z",
				},
			],
		}));
		const result = (await invoke({ plan: "Plate", phase: "5/21" })) as {
			message?: string;
			data?: { warning?: string };
		};
		expect(result.data?.warning).toContain("Do not work on this phase");
		expect(result.message).toContain(
			"another session already works on phase 5 of plan Plate",
		);
		expect(result.message).toContain(
			"workspace SOL-3079 basis-preset, terminal t-old",
		);
		expect(result.message).toContain("Do not work on this phase as well");
	});

	test("--clear removes the progress", async () => {
		await invoke({ clear: true });
		expect(clear).toHaveBeenCalledTimes(1);
		expect(report).not.toHaveBeenCalled();
	});
});
