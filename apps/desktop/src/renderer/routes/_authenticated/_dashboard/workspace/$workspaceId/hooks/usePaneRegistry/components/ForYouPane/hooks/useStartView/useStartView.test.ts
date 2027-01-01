import { expect, test } from "bun:test";
import { renderHook } from "@testing-library/react";
import { useStartView } from "./useStartView";

const start = (mockUps: number, actions: number) =>
	renderHook((input) => useStartView(input), {
		initialProps: {
			ready: true,
			mockUps,
			actions,
			fallback: "planner" as const,
		},
	});

test("starts on the first tab where something waits", () => {
	expect(start(1, 3).result.current).toBe("mockups");
	expect(start(0, 3).result.current).toBe("actions");
	expect(start(0, 0).result.current).toBe("planner");
});

test("waits for the lists, and then no longer moves", () => {
	const input = { mockUps: 0, actions: 0, fallback: "planner" as const };
	const { result, rerender } = renderHook((props) => useStartView(props), {
		initialProps: { ...input, ready: false },
	});
	expect(result.current).toBe("planner");
	rerender({ ...input, ready: true, mockUps: 1 });
	expect(result.current).toBe("mockups");
	rerender({ ...input, ready: true, actions: 2 });
	expect(result.current).toBe("mockups");
});
