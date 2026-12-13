import { afterEach, describe, expect, test } from "bun:test";
import {
	NEXT_ACTIONS,
	READER_PROBLEMS,
	REASON_CODES,
	SNAPSHOT_PROBLEMS,
} from "@superset/host-service/planner-reasons";
import { cleanup, renderHook } from "@testing-library/react";
import { usePlannerReasonText } from "./usePlannerReasonText";

afterEach(cleanup);

describe("planner reason text", () => {
	test("every reason code the host can send has a text", () => {
		const { result } = renderHook(() => usePlannerReasonText());
		expect([...result.current.codes].sort()).toEqual([...REASON_CODES].sort());
		for (const code of REASON_CODES) {
			expect(
				result.current.reason({ code, params: {} }).length,
			).toBeGreaterThan(0);
		}
	});

	test("every reason has a heading for the phases that stand still for it", () => {
		const { result } = renderHook(() => usePlannerReasonText());
		for (const code of REASON_CODES) {
			expect(result.current.group({ code, params: {} }).length).toBeGreaterThan(
				0,
			);
		}
		expect(result.current.group({ code: "plan-paused", params: {} })).not.toBe(
			result.current.reason({ code: "plan-paused", params: {} }),
		);
	});

	test("parameters land in the text, and every next action has an entry", () => {
		const { result } = renderHook(() => usePlannerReasonText());
		expect(
			result.current.reason({
				code: "file-overlap",
				params: { file: "inbox.ts", phase: "F1" },
			}),
		).toContain("inbox.ts");
		for (const action of NEXT_ACTIONS) {
			expect(result.current.nextAction(action) === null).toBe(
				action === "none",
			);
		}
	});

	test("every source problem the host can report has a text", () => {
		const { result } = renderHook(() => usePlannerReasonText());
		expect([...result.current.problemCodes].sort()).toEqual(
			[...SNAPSHOT_PROBLEMS, ...READER_PROBLEMS].sort(),
		);
		expect(result.current.problem("stale")).not.toBe("stale");
	});
});
