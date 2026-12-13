import { afterEach, describe, expect, test } from "bun:test";
import {
	NEXT_ACTIONS,
	REASON_CODES,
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
});
