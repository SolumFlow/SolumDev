import { expect, test } from "bun:test";
import type { ApiClient } from "../types";
import { LINKED_ACTIONS_TTL_MS, LinkedActionReader } from "./linked-actions";

const LABEL = "shop-questions";

function issue(identifier: string, changes: Record<string, unknown> = {}) {
	return {
		identifier,
		title: `Question ${identifier}`,
		url: `https://linear.app/example/issue/${identifier}`,
		createdAt: "2026-12-14T09:00:00.000Z",
		updatedAt: "2026-12-14T09:00:00.000Z",
		labels: [{ name: LABEL }],
		...changes,
	};
}

function setup(pages: ReturnType<typeof issue>[][]) {
	const clock = { now: 1_000_000 };
	const calls: string[] = [];
	const state = { pages, error: null as unknown };
	const api = {
		integration: {
			linear: {
				issues: {
					query: async (input: { cursor: string | null }) => {
						calls.push("list");
						if (state.error) throw state.error;
						const page = Number(input.cursor ?? 0);
						return {
							issues: state.pages[page] ?? [],
							nextCursor: state.pages[page + 1] ? String(page + 1) : null,
						};
					},
				},
				issue: {
					query: async ({ issueId }: { issueId: string }) => {
						calls.push(issueId);
						return { description: `Text of ${issueId}` };
					},
				},
			},
		},
	} as unknown as ApiClient;
	const reader = new LinkedActionReader(api, "org", () => clock.now);
	return { reader, clock, calls, state };
}

const names = (read: { items: { identifier: string }[] }) =>
	read.items.map((item) => item.identifier);

test("every page is read, and only issues with the label and a Linear link stay", async () => {
	const { reader } = setup([
		[
			issue("EX-1"),
			issue("EX-2", { labels: [{ name: "other" }] }),
			issue("EX-3", { url: "https://linear.app.example.com/EX-3" }),
		],
		[issue("EX-4", { createdAt: "2026-12-15T09:00:00.000Z" })],
	]);

	const read = await reader.read(LABEL);

	expect(read.problem).toBeNull();
	expect(names(read)).toEqual(["EX-4", "EX-1"]);
	expect(read.items[0]?.description).toBe("Text of EX-4");
});

test("a second read waits its turn, and a text is fetched again only after a change", async () => {
	const { reader, clock, calls, state } = setup([
		[issue("EX-1"), issue("EX-2")],
	]);
	await Promise.all([reader.read(LABEL), reader.read(LABEL)]);
	await reader.read(LABEL);
	expect(calls).toEqual(["list", "EX-1", "EX-2"]);

	calls.length = 0;
	state.pages = [
		[issue("EX-1"), issue("EX-2", { updatedAt: "2026-12-16T09:00:00.000Z" })],
	];
	clock.now += LINKED_ACTIONS_TTL_MS;
	await reader.read(LABEL);
	expect(calls).toEqual(["list", "EX-2"]);

	calls.length = 0;
	await reader.read(LABEL, { fresh: true });
	expect(calls).toEqual(["list"]);
});

test("without a connection the last items stay, without access they go", async () => {
	const { reader, clock, state } = setup([[issue("EX-1")]]);
	const { readAt } = await reader.read(LABEL);
	clock.now += LINKED_ACTIONS_TTL_MS;

	state.error = new Error("fetch failed");
	const unreachable = await reader.read(LABEL);
	expect(unreachable).toMatchObject({ problem: "unreachable", readAt });
	expect(names(unreachable)).toEqual(["EX-1"]);

	state.error = { data: { code: "PRECONDITION_FAILED" } };
	const none = { readAt: null, items: [] };
	expect(await reader.read(LABEL)).toEqual({ problem: "no-access", ...none });
	state.error = new Error("fetch failed");
	expect(await reader.read(LABEL)).toEqual({ problem: "unreachable", ...none });
});

test("what is still being read when the user signs out is not kept", async () => {
	const { reader, state } = setup([[issue("EX-1")]]);
	const reading = reader.read(LABEL);
	reader.clear();
	await reading;

	state.error = new Error("fetch failed");
	expect((await reader.read(LABEL)).items).toEqual([]);
});
