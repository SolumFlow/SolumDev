import { describe, expect, test } from "bun:test";
import {
	type ChangeSnapshot,
	keepRecent,
	recentChanges,
} from "./recentChanges";

const AT = 1_000;

function snapshot(
	session: Partial<ChangeSnapshot["sessions"][number]> = {},
	done: number[] = [1],
): ChangeSnapshot {
	return {
		sessions: [
			{
				id: "w1",
				name: "rule-table",
				phase: { current: 3, name: "Editor" },
				checks: [{ name: "e2e", state: "running" }],
				questions: 0,
				...session,
			},
		],
		plans: [{ key: "261201-plate", title: "Plate as editor", done }],
	};
}

const lines = (before: ChangeSnapshot | null, after: ChangeSnapshot) =>
	recentChanges(before, after, AT).map((change) => change.message.message);

describe("recentChanges", () => {
	test("a session that starts a new phase", () => {
		expect(
			lines(snapshot(), snapshot({ phase: { current: 4, name: "Wrap-up" } })),
		).toEqual(["rule-table started phase 4 · Wrap-up"]);
	});

	test("a check that turns green or red", () => {
		expect(
			lines(
				snapshot(),
				snapshot({ checks: [{ name: "e2e", state: "passed" }] }),
			),
		).toEqual(["Check e2e passed in rule-table"]);
		expect(
			lines(
				snapshot(),
				snapshot({ checks: [{ name: "e2e", state: "failed" }] }),
			),
		).toEqual(["Check e2e failed in rule-table"]);
	});

	test("a new question", () => {
		expect(lines(snapshot(), snapshot({ questions: 1 }))).toEqual([
			"Question from rule-table",
		]);
	});

	test("a phase of a plan that is done", () => {
		expect(lines(snapshot(), snapshot({}, [1, 2]))).toEqual([
			"Plan Plate as editor: phase 2 done",
		]);
	});

	test("each kind of change has its own tone", () => {
		const tones = (after: ChangeSnapshot) =>
			recentChanges(snapshot(), after, AT).map((change) => change.tone);
		expect(tones(snapshot({ phase: { current: 4, name: null } }))).toEqual([
			"busy",
		]);
		expect(
			tones(snapshot({ checks: [{ name: "e2e", state: "passed" }] })),
		).toEqual(["ok"]);
		expect(
			tones(snapshot({ checks: [{ name: "e2e", state: "failed" }] })),
		).toEqual(["bad"]);
		expect(tones(snapshot({ questions: 1 }))).toEqual(["you"]);
	});

	test("no line for the first snapshot or for nothing that changed", () => {
		expect(lines(null, snapshot())).toEqual([]);
		expect(lines(snapshot(), snapshot())).toEqual([]);
	});

	test("keeps the six newest lines", () => {
		const many = Array.from({ length: 8 }, (_, index) => ({
			key: String(index),
			at: index,
			message: { id: String(index) },
		}));
		expect(keepRecent([], many).map((change) => change.key)).toEqual([
			"7",
			"6",
			"5",
			"4",
			"3",
			"2",
		]);
	});
});
