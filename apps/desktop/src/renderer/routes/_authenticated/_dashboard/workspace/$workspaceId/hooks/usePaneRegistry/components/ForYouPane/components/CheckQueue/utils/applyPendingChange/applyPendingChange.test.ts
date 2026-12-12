import { describe, expect, test } from "bun:test";
import type { CheckQueueSnapshot } from "../../../../hooks/useCheckQueue/types";
import { applyPendingChange, pendingEntryIds } from "./applyPendingChange";

function entry(id: string) {
	return {
		id,
		task: "test:unit",
		label: "unit",
		branch: null,
		commit: null,
		worktree: null,
		since: null,
		movable: true,
		cancellable: true,
		estimate: null,
	};
}

const snapshot: CheckQueueSnapshot = {
	version: 1,
	measuredAt: "2026-12-12T11:00:00Z",
	dev: null,
	computers: [
		{
			id: "server-a",
			name: "Server A",
			kind: "linux",
			reachable: true,
			error: null,
			measuredAt: "2026-12-12T11:00:00Z",
			hours: null,
			can: [],
			metrics: null,
			recent: [],
			lanes: [
				{
					id: "heavy",
					name: "heavy",
					running: null,
					waiting: [entry("a:1"), entry("a:2"), entry("a:3")],
				},
			],
		},
	],
};

const order = (result: CheckQueueSnapshot) =>
	result.computers[0]?.lanes[0]?.waiting.map((item) => item.id);

describe("applyPendingChange", () => {
	test("to the front, before another, and down by moving the next one up", () => {
		expect(
			order(
				applyPendingChange(snapshot, {
					kind: "move",
					entryId: "a:3",
					toFront: true,
				}),
			),
		).toEqual(["a:3", "a:1", "a:2"]);
		expect(
			order(
				applyPendingChange(snapshot, {
					kind: "move",
					entryId: "a:3",
					before: "a:2",
				}),
			),
		).toEqual(["a:1", "a:3", "a:2"]);
	});

	test("an id that left the queue changes nothing, and a cancel keeps the row until it is gone", () => {
		expect(
			order(
				applyPendingChange(snapshot, {
					kind: "move",
					entryId: "a:9",
					toFront: true,
				}),
			),
		).toEqual(["a:1", "a:2", "a:3"]);
		expect(
			order(
				applyPendingChange(snapshot, {
					kind: "move",
					entryId: "a:1",
					before: "a:9",
				}),
			),
		).toEqual(["a:1", "a:2", "a:3"]);
		expect(
			order(applyPendingChange(snapshot, { kind: "cancel", entryId: "a:2" })),
		).toEqual(["a:1", "a:2", "a:3"]);
		expect([
			...pendingEntryIds({ kind: "move", entryId: "a:3", before: "a:2" }),
		]).toEqual(["a:3", "a:2"]);
	});
});
