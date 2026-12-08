import { describe, expect, it } from "bun:test";
import type { Pane, Tab } from "../../../../types";
import type { PaneRegistry } from "../../../types";
import { resolveTabAppearance } from "./resolveTabAppearance";
import { resolveTabTitle } from "./resolveTabTitle";

interface TestData {
	label?: string;
}

const registry: PaneRegistry<TestData> = {
	titled: {
		renderPane: () => null,
		getTitle: (pane) => pane.data.label ?? "",
	},
	untitled: {
		renderPane: () => null,
		// no getTitle — exercises the fallback path
	},
};

const untitled = (number: number) => `Untitled ${number}`;

function pane(id: string, kind: string, label?: string): Pane<TestData> {
	return { id, kind, data: { label } };
}

function tab(args: {
	id: string;
	titleOverride?: string;
	agentLabel?: Tab<TestData>["agentLabel"];
	activePaneId: string | null;
	panes: Pane<TestData>[];
}): Tab<TestData> {
	const panesMap: Record<string, Pane<TestData>> = {};
	for (const p of args.panes) panesMap[p.id] = p;
	return {
		id: args.id,
		titleOverride: args.titleOverride,
		agentLabel: args.agentLabel,
		createdAt: 0,
		activePaneId: args.activePaneId,
		layout: { type: "pane", paneId: args.panes[0]?.id ?? "" },
		panes: panesMap,
	};
}

describe("resolveTabTitle", () => {
	it("uses tab.titleOverride when set", () => {
		const t = tab({
			id: "t1",
			titleOverride: "Custom",
			activePaneId: "p1",
			panes: [pane("p1", "titled", "from-pane")],
		});
		expect(resolveTabTitle(t, [t], registry, untitled)).toBe("Custom");
	});

	it("single-pane: elevates pane.titleOverride", () => {
		const p = {
			...pane("p1", "titled", "registry"),
			titleOverride: "Override",
		};
		const t = tab({ id: "t1", activePaneId: "p1", panes: [p] });
		expect(resolveTabTitle(t, [t], registry, untitled)).toBe("Override");
	});

	it("single-pane: elevates registry.getTitle", () => {
		const t = tab({
			id: "t1",
			activePaneId: "p1",
			panes: [pane("p1", "titled", "from-registry")],
		});
		expect(resolveTabTitle(t, [t], registry, untitled)).toBe("from-registry");
	});

	it("single-pane: falls back to Tab N when registry returns empty", () => {
		const t = tab({
			id: "t1",
			activePaneId: "p1",
			panes: [pane("p1", "untitled")],
		});
		expect(resolveTabTitle(t, [t], registry, untitled)).toBe("Untitled 1");
	});

	it("multi-pane: elevates active pane's title", () => {
		const t = tab({
			id: "t1",
			activePaneId: "p2",
			panes: [pane("p1", "titled", "first"), pane("p2", "titled", "second")],
		});
		expect(resolveTabTitle(t, [t], registry, untitled)).toBe("second");
	});

	it("multi-pane: falls back to Tab N when active pane has no title", () => {
		const t = tab({
			id: "t1",
			activePaneId: "p2",
			panes: [pane("p1", "titled", "first"), pane("p2", "untitled")],
		});
		expect(resolveTabTitle(t, [t], registry, untitled)).toBe("Untitled 1");
	});

	it("multi-pane: falls back to Tab N when activePaneId references missing pane", () => {
		const t = tab({
			id: "t1",
			activePaneId: "stale",
			panes: [pane("p1", "titled", "first"), pane("p2", "titled", "second")],
		});
		expect(resolveTabTitle(t, [t], registry, untitled)).toBe("Untitled 1");
	});

	it("multi-pane: falls back to Tab N when activePaneId is null", () => {
		const t = tab({
			id: "t1",
			activePaneId: null,
			panes: [pane("p1", "titled", "first"), pane("p2", "titled", "second")],
		});
		expect(resolveTabTitle(t, [t], registry, untitled)).toBe("Untitled 1");
	});

	it("uses tab index from the tabs array for the Tab N fallback", () => {
		const t1 = tab({
			id: "t1",
			activePaneId: "p1",
			panes: [pane("p1", "untitled")],
		});
		const t2 = tab({
			id: "t2",
			activePaneId: "p2",
			panes: [pane("p2", "untitled")],
		});
		expect(resolveTabTitle(t2, [t1, t2], registry, untitled)).toBe(
			"Untitled 2",
		);
	});
});

describe("resolveTabTitle precedence", () => {
	const named = (overrides: Partial<Pane<TestData>> = {}) => ({
		...pane("p1", "titled", "registry"),
		defaultTitle: "Claude",
		...overrides,
	});

	it("puts the user's tab name above the agent's", () => {
		const t = tab({
			id: "t1",
			titleOverride: "Mine",
			agentLabel: { title: "Agent" },
			activePaneId: "p1",
			panes: [named({ titleOverride: "Pane" })],
		});
		expect(resolveTabTitle(t, [t], registry, untitled, "live")).toBe("Mine");
	});

	it("puts the agent's name above the user's pane name and the live title", () => {
		const t = tab({
			id: "t1",
			agentLabel: { title: "Agent" },
			activePaneId: "p1",
			panes: [named({ titleOverride: "Pane" })],
		});
		expect(resolveTabTitle(t, [t], registry, untitled, "live")).toBe("Agent");
	});

	it("puts the user's pane name above the live title", () => {
		const t = tab({
			id: "t1",
			activePaneId: "p1",
			panes: [named({ titleOverride: "Pane" })],
		});
		expect(resolveTabTitle(t, [t], registry, untitled, "live")).toBe("Pane");
	});

	it("lets a live title replace the starting name", () => {
		const t = tab({ id: "t1", activePaneId: "p1", panes: [named()] });
		expect(resolveTabTitle(t, [t], registry, untitled, "Websiterelease")).toBe(
			"Websiterelease",
		);
	});

	it("shows the starting name until a live title arrives", () => {
		const t = tab({ id: "t1", activePaneId: "p1", panes: [named()] });
		expect(resolveTabTitle(t, [t], registry, untitled)).toBe("Claude");
	});
});

describe("resolveTabAppearance", () => {
	it("prefers the user's color and emoji over the agent's", () => {
		const t = {
			...tab({ id: "t1", activePaneId: null, panes: [] }),
			color: "blue" as const,
			agentLabel: { color: "red" as const, emoji: "🧪" },
		};
		expect(resolveTabAppearance(t)).toEqual({ color: "blue", emoji: "🧪" });
	});

	it("shows nothing for a tab without either", () => {
		const t = tab({ id: "t1", activePaneId: null, panes: [] });
		expect(resolveTabAppearance(t)).toEqual({
			color: undefined,
			emoji: undefined,
		});
	});
});
