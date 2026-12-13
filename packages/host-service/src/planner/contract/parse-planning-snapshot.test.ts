import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import demo from "./examples/demo-001.json";
import { parsePlanningSnapshot } from "./parse-planning-snapshot";
import { REDACTED } from "./redact-secrets";
import {
	JSON_SCHEMA_FILE,
	renderPlanningSnapshotJsonSchema,
} from "./write-planning-snapshot-json-schema";

const NOON = Date.parse("2026-12-13T12:00:00Z");
const clone = () => structuredClone(demo) as Record<string, unknown>;

describe("planning snapshot contract v1", () => {
	test("the JSON schema file is what the zod schema generates", () => {
		expect(JSON.parse(readFileSync(JSON_SCHEMA_FILE, "utf8"))).toEqual(
			JSON.parse(renderPlanningSnapshotJsonSchema()),
		);
	});

	test("the example of the assignment parses, short source form included", () => {
		const result = parsePlanningSnapshot(demo, { readAt: NOON });
		if (!result.ok) throw new Error(result.problem.code);
		expect(result.snapshot.problems).toEqual([]);
		expect(result.snapshot.sources.map((s) => s.measuredAt)).toEqual([
			NOON,
			NOON,
			NOON,
			NOON,
		]);
		expect(result.snapshot.plans[0]?.phases.map((p) => p.id)).toEqual([
			"F1",
			"F2",
			"F3",
		]);
	});

	test("another version is unsupported and blocks everything of the project", () => {
		const raw = { ...clone(), version: 2 };
		const result = parsePlanningSnapshot(raw, { readAt: NOON });
		expect(result.ok).toBe(false);
		if (result.ok) return;
		expect(result.problem.code).toBe("unsupported-version");
		expect(result.problem.blocks).toContain("monitor");
	});

	test("a missing source is reported and stops starts only", () => {
		const raw = clone();
		raw.sources = {
			plan: "ok",
			linear: "failed",
			git: { status: "unknown", measuredAt: null },
		};
		const result = parsePlanningSnapshot(raw, { readAt: NOON });
		if (!result.ok) throw new Error(result.problem.code);
		expect(result.snapshot.problems.map((p) => [p.code, p.source])).toEqual([
			["source-failed", "linear"],
			["source-unknown", "git"],
		]);
		expect(result.snapshot.problems[0]?.blocks).not.toContain("monitor");
	});

	test("null dependencies stay null, an empty list stays empty", () => {
		const raw = clone();
		const phases = (raw.plans as { phases: Record<string, unknown>[] }[])[0]
			?.phases;
		if (!phases?.[1]) throw new Error("no phase");
		phases[1].dependsOn = null;
		const result = parsePlanningSnapshot(raw, { readAt: NOON });
		if (!result.ok) throw new Error(result.problem.code);
		const parsed = result.snapshot.plans[0]?.phases;
		expect(parsed?.[0]?.dependsOn).toEqual([]);
		expect(parsed?.[1]?.dependsOn).toBeNull();
	});

	test("an old snapshot is stale", () => {
		const result = parsePlanningSnapshot(demo, {
			readAt: NOON + 11 * 60_000,
		});
		if (!result.ok) throw new Error(result.problem.code);
		expect(result.snapshot.problems.some((p) => p.code === "stale")).toBe(true);
	});

	test("a measurement more than two minutes ahead is refused", () => {
		const result = parsePlanningSnapshot(demo, { readAt: NOON - 3 * 60_000 });
		expect(result.ok).toBe(false);
		if (result.ok) return;
		expect(result.problem.code).toBe("measured-in-future");
	});

	test("a measurement a little ahead counts from the read moment", () => {
		const result = parsePlanningSnapshot(demo, { readAt: NOON - 60_000 });
		if (!result.ok) throw new Error(result.problem.code);
		expect(result.snapshot.measuredAt).toBe(NOON - 60_000);
	});

	test("a too long string is invalid", () => {
		const raw = { ...clone(), snapshotId: "x".repeat(201) };
		const result = parsePlanningSnapshot(raw, { readAt: NOON });
		expect(result.ok ? null : result.problem.code).toBe("invalid-schema");
	});

	test("a path that climbs out of the project is invalid", () => {
		for (const path of ["../secrets.ts", "/etc/passwd", "a/../../b"]) {
			const raw = clone();
			const phases = (raw.plans as { phases: Record<string, unknown>[] }[])[0]
				?.phases;
			if (!phases?.[2]) throw new Error("no phase");
			phases[2].files = [path];
			const result = parsePlanningSnapshot(raw, { readAt: NOON });
			expect(result.ok ? null : result.problem.code).toBe("invalid-schema");
		}
	});

	test("old v1 examples without pull requests stay valid, a secret in an error is removed", () => {
		const raw = clone();
		raw.pullRequests = [
			{
				number: 501,
				headSha: "abcdef1",
				testedBaseSha: null,
				runId: null,
				attempt: 1,
				state: "failed",
				stateSince: "2026-12-13T11:50:00Z",
				errorSignature:
					"fetch failed: token=ghp_abcdefghijklmnopqrstuvwxyz0123 refused",
			},
		];
		const result = parsePlanningSnapshot(raw, { readAt: NOON });
		if (!result.ok) throw new Error(result.problem.code);
		expect(result.snapshot.pullRequests[0]?.errorSignature).toBe(
			`fetch failed: ${REDACTED} refused`,
		);
		const without = parsePlanningSnapshot(demo, { readAt: NOON });
		expect(without.ok && without.snapshot.pullRequests).toEqual([]);
	});

	test("the example file is the literal example of the assignment", () => {
		const text = readFileSync(
			join(import.meta.dirname, "examples/demo-001.json"),
			"utf8",
		);
		expect(JSON.parse(text).legacy).toEqual({
			candidate: null,
			reason: "file_conflict",
		});
	});
});
