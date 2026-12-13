import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import demo from "./example-snapshots/demo-001.json";
import unknownStatuses from "./example-snapshots/unknown-statuses-and-listed-pull-requests.json";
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

	test("a file list with a path outside the project is unknown as a whole", () => {
		for (const path of ["../secrets.ts", "/etc/passwd", "a/../../b"]) {
			const raw = clone();
			const phases = (raw.plans as { phases: Record<string, unknown>[] }[])[0]
				?.phases;
			if (!phases?.[2]) throw new Error("no phase");
			phases[2].files = ["taal.ts", path];
			const result = parsePlanningSnapshot(raw, { readAt: NOON });
			if (!result.ok) throw new Error(result.problem.code);
			expect(result.snapshot.plans[0]?.phases[2]?.files).toBeNull();
			expect(result.snapshot.plans[0]?.phases[1]?.files).toEqual(["inbox.ts"]);
		}
	});

	test("a plan that does not fit costs only itself and says where", () => {
		const raw = clone();
		const plans = raw.plans as Record<string, unknown>[];
		plans.push({ id: "Q", status: "Todo", phases: [{ id: "G1" }] });
		const result = parsePlanningSnapshot(raw, { readAt: NOON });
		if (!result.ok) throw new Error(result.problem.code);
		expect(result.snapshot.plans.map((plan) => plan.id)).toEqual(["P"]);
		expect(result.snapshot.problems).toEqual([
			{
				code: "plan-unreadable",
				source: "Q",
				blocks: ["start", "resume", "reserve"],
				measuredAt: NOON,
				detail: expect.stringContaining("phases.0.status"),
			},
		]);
	});

	test("a snapshot that does not fit at the top says where", () => {
		const result = parsePlanningSnapshot(
			{ ...clone(), baseSha: "not a sha" },
			{ readAt: NOON },
		);
		expect(result.ok ? null : result.problem).toMatchObject({
			code: "invalid-schema",
			detail: expect.stringContaining("baseSha"),
		});
	});

	test("a project that knows no status says null, and it stays null", () => {
		const result = parsePlanningSnapshot(unknownStatuses, { readAt: NOON });
		if (!result.ok) throw new Error(result.problem.code);
		const [checkout, returns] = result.snapshot.plans;
		expect(returns?.status).toBeNull();
		expect(
			checkout?.phases.map((phase) => [phase.status, phase.fileStatus]),
		).toContainEqual([null, "completed"]);
		expect(checkout?.workspaces).toEqual([{ id: "workspace-1" }]);
	});

	test("a phase named by its path gets a key without a slash, also where others depend on it", () => {
		const result = parsePlanningSnapshot(unknownStatuses, { readAt: NOON });
		if (!result.ok) throw new Error(result.problem.code);
		const phases = result.snapshot.plans[0]?.phases ?? [];
		const named = "plans:261201-checkout:phase-06-export.md";
		expect(phases.map((phase) => phase.id)).toContain(named);
		expect(phases.find((phase) => phase.id === "SHOP-17")?.dependsOn).toEqual([
			named,
		]);
	});

	test("listed pull requests carry no state, so the snapshot says they are not watched", () => {
		const result = parsePlanningSnapshot(unknownStatuses, { readAt: NOON });
		if (!result.ok) throw new Error(result.problem.code);
		expect(result.snapshot.pullRequests).toEqual([]);
		expect(result.snapshot.problems).toEqual([
			{
				code: "pull-requests-unwatched",
				source: "pullRequests",
				blocks: [],
				measuredAt: NOON,
				count: 1,
			},
		]);
	});

	test("a project's own words for a source that failed, is missing or is old are understood", () => {
		const raw = structuredClone(unknownStatuses) as unknown as {
			sources: Record<string, { status: string }>;
		};
		if (!raw.sources.linear || !raw.sources.git || !raw.sources.prs) {
			throw new Error("no sources");
		}
		raw.sources.linear.status = "error";
		raw.sources.git.status = "missing";
		raw.sources.prs.status = "stale";
		const result = parsePlanningSnapshot(raw, { readAt: NOON });
		if (!result.ok) throw new Error(result.problem.code);
		const of = (name: string) =>
			result.snapshot.sources.find((source) => source.name === name)?.status;
		expect([of("linear"), of("git"), of("prs")]).toEqual([
			"failed",
			"unknown",
			"stale",
		]);
		expect(
			result.snapshot.problems
				.filter((problem) => problem.blocks.includes("start"))
				.map((problem) => [problem.source, problem.code]),
		).toEqual([
			["linear", "source-failed"],
			["git", "source-unknown"],
			["prs", "stale"],
		]);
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
			join(import.meta.dirname, "example-snapshots/demo-001.json"),
			"utf8",
		);
		expect(JSON.parse(text).legacy).toEqual({
			candidate: null,
			reason: "file_conflict",
		});
	});
});
