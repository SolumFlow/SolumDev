import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import { withLocalHostService } from "../../../lib/host/test-helpers";
import command from "./command";

const layout = { activeTabId: null, tabs: [] };
let labelError: Error | null = null;

const label = mock(async () => {
	if (labelError) throw labelError;
	return { paneId: "pane-1", tabId: "tab-1", layout };
});

withLocalHostService("org-1", { "panes.label": label as never });

function invoke(options: Record<string, unknown>) {
	return command.run({
		ctx: { config: { organizationId: "org-1" }, bearer: "bearer" } as never,
		args: {} as never,
		options: { workspace: "ws-1", terminal: "term-1", ...options } as never,
		signal: new AbortController().signal,
	});
}

beforeEach(() => {
	labelError = null;
	label.mockClear();
});

afterEach(() => {
	labelError = null;
});

describe("panes label", () => {
	test("sends the name, color and emoji for the terminal's tab", async () => {
		await invoke({ title: "Proef", color: "green", emoji: "🧪" });
		expect(label).toHaveBeenLastCalledWith({
			workspaceId: "ws-1",
			terminalId: "term-1",
			title: "Proef",
			color: "green",
			emoji: "🧪",
		});
	});

	test("turns none into removing a value", async () => {
		await invoke({ color: "none", emoji: "none" });
		expect(label).toHaveBeenLastCalledWith({
			workspaceId: "ws-1",
			terminalId: "term-1",
			title: undefined,
			color: null,
			emoji: null,
		});
	});

	test("--clear removes everything the agent set", async () => {
		await invoke({ clear: true });
		expect(label).toHaveBeenLastCalledWith({
			workspaceId: "ws-1",
			terminalId: "term-1",
			clear: true,
		});
	});

	test("refuses more than one emoji, a long title, and nothing to set", async () => {
		await expect(invoke({ emoji: "🐛🧪" })).rejects.toThrow("one emoji");
		await expect(invoke({ title: "x".repeat(61) })).rejects.toThrow("limit");
		await expect(invoke({})).rejects.toThrow("Nothing to set");
		expect(label).not.toHaveBeenCalled();
	});

	test("needs a terminal outside a Paradev terminal", async () => {
		await expect(invoke({ terminal: undefined, title: "x" })).rejects.toThrow(
			"No terminal to label",
		);
	});

	test("asks for a desktop update when the app does not know the op", async () => {
		labelError = new Error("✖ Invalid input\n  → at op.type");
		await expect(invoke({ title: "x" })).rejects.toThrow(
			"cannot label tabs yet",
		);
	});
});
