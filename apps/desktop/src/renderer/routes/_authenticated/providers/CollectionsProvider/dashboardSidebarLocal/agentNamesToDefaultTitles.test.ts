import { describe, expect, it } from "bun:test";
import type { Pane, Tab, WorkspaceState } from "@superset/panes";
import { agentNamesToDefaultTitles } from "./agentNamesToDefaultTitles";

function pane(id: string, extra: Partial<Pane<unknown>> = {}): Pane<unknown> {
	return { id, kind: "terminal", data: { terminalId: id }, ...extra };
}

function tab(panes: Pane<unknown>[], extra: Partial<Tab<unknown>> = {}) {
	return {
		id: "t1",
		createdAt: 0,
		activePaneId: panes[0]?.id ?? null,
		layout: { type: "pane" as const, paneId: panes[0]?.id ?? "" },
		panes: Object.fromEntries(panes.map((p) => [p.id, p])),
		...extra,
	};
}

function layout(...tabs: Tab<unknown>[]): WorkspaceState<unknown> {
	return { version: 1, tabs, activeTabId: tabs[0]?.id ?? null };
}

describe("agentNamesToDefaultTitles", () => {
	it("turns a tab named after an agent into its pane's starting name", () => {
		const [moved] = agentNamesToDefaultTitles(
			layout(tab([pane("p1")], { titleOverride: "Claude" })),
		).tabs;
		expect(moved).not.toHaveProperty("titleOverride");
		expect(moved?.panes.p1?.defaultTitle).toBe("Claude");
	});

	it("turns a pane named after an agent into its starting name", () => {
		const [moved] = agentNamesToDefaultTitles(
			layout(tab([pane("p1", { titleOverride: "Codex" })])),
		).tabs;
		expect(moved?.panes.p1).not.toHaveProperty("titleOverride");
		expect(moved?.panes.p1?.defaultTitle).toBe("Codex");
	});

	it("leaves a name that is not exactly an agent's", () => {
		const original = layout(
			tab([pane("p1", { titleOverride: "Claude review" })], {
				titleOverride: "claude",
			}),
		);
		const [kept] = agentNamesToDefaultTitles(original).tabs;
		expect(kept?.titleOverride).toBe("claude");
		expect(kept?.panes.p1?.titleOverride).toBe("Claude review");
		expect(kept?.panes.p1).not.toHaveProperty("defaultTitle");
	});

	it("keeps the tab name when no agent runs in the tab", () => {
		const [kept] = agentNamesToDefaultTitles(
			layout(tab([pane("p1", { kind: "file" })], { titleOverride: "Claude" })),
		).tabs;
		expect(kept?.titleOverride).toBe("Claude");
		expect(kept?.panes.p1).not.toHaveProperty("defaultTitle");
	});

	it("gives the name to the agent pane when a file pane is active", () => {
		const [moved] = agentNamesToDefaultTitles(
			layout(
				tab([pane("file", { kind: "file" }), pane("agent")], {
					titleOverride: "Claude",
				}),
			),
		).tabs;
		expect(moved).not.toHaveProperty("titleOverride");
		expect(moved?.panes.file).not.toHaveProperty("defaultTitle");
		expect(moved?.panes.agent?.defaultTitle).toBe("Claude");
	});
});
