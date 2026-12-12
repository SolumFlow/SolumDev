import { afterEach, expect, test } from "bun:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	readVoormanAssessment,
	voormanAssessmentPath,
} from "./voorman-assessment-file";
import {
	addVoormanRequest,
	canAnswer,
	readVoormanRequests,
	updateVoormanRequests,
	type VoormanRequest,
	voormanRequestsPath,
} from "./voorman-requests-file";

const dirs: string[] = [];
afterEach(async () => {
	await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true })));
});

async function tempDir(): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), "voorman-board-"));
	dirs.push(dir);
	return dir;
}

const request = (
	id: string,
	status: VoormanRequest["status"] = "open",
): VoormanRequest => ({
	id,
	kind: "merge",
	target: { plan: "plate", pr: 531, head: "bbce834" },
	requestedAt: 1,
	status,
});

test("requests survive a round trip and an unreadable file is kept aside", async () => {
	const path = voormanRequestsPath(await tempDir());
	await updateVoormanRequests(path, (requests) => ({
		requests: [...requests, request("request-1")],
		result: undefined,
	}));
	expect((await readVoormanRequests(path)).map((item) => item.id)).toEqual([
		"request-1",
	]);
	await writeFile(path, "not json");
	await updateVoormanRequests(path, (requests) => ({
		requests: [...requests, request("request-2")],
		result: undefined,
	}));
	expect(await readFile(`${path}.broken`, "utf8")).toBe("not json");
	expect((await readVoormanRequests(path)).map((item) => item.id)).toEqual([
		"request-2",
	]);
});

test("an assessment from an older or broken round reads as none", async () => {
	const dir = await tempDir();
	const path = voormanAssessmentPath(dir);
	expect(await readVoormanAssessment(path)).toBeNull();
	await updateVoormanRequests(voormanRequestsPath(dir), (requests) => ({
		requests,
		result: 0,
	}));
	await writeFile(
		path,
		JSON.stringify({
			version: 1,
			roundAt: "2026-12-12T15:00:00Z",
			plans: [
				{
					plan: "plate",
					next: 14,
					phases: [
						{
							phase: 11,
							verdict: "held",
							reason: "dependency",
							detail: "waits for #512",
						},
						{ phase: 14, verdict: "candidate" },
					],
				},
			],
		}),
	);
	const read = await readVoormanAssessment(path);
	expect(read?.plans[0]?.phases[0]).toEqual({
		phase: 11,
		verdict: "held",
		reason: "dependency",
		detail: "waits for #512",
		source: null,
	});
	await writeFile(path, JSON.stringify({ version: 2 }));
	expect(await readVoormanAssessment(path)).toBeNull();
});

test("a second click or a second window asks once; a new head is a new request", () => {
	const first = addVoormanRequest([], request("request-1"), 5);
	const again = addVoormanRequest(first.requests, request("request-1"), 6);
	const otherWindow = addVoormanRequest(
		again.requests,
		request("request-2"),
		7,
	);
	expect(otherWindow.requests).toHaveLength(1);
	expect(otherWindow.result.id).toBe("request-1");
	const newHead = addVoormanRequest(
		otherWindow.requests,
		{
			...request("request-3"),
			target: { plan: "plate", pr: 531, head: "ccce834" },
		},
		8,
	);
	expect(newHead.requests).toHaveLength(2);
	const afterDone = addVoormanRequest(
		[{ ...request("request-1"), status: "done" }],
		request("request-4"),
		9,
	);
	expect(afterDone.requests).toHaveLength(2);
});

test("a merge of several PRs keeps its order, and the same list asks once", () => {
	const merge = (id: string, more: number[]) => ({
		id,
		kind: "merge" as const,
		target: { pr: 531, head: "bbce834" },
		more: more.map((pr) => ({ pr, head: "aaaa111" })),
	});
	const first = addVoormanRequest([], merge("request-1", [533]), 1);
	const same = addVoormanRequest(first.requests, merge("request-2", [533]), 2);
	expect(same.requests).toHaveLength(1);
	const other = addVoormanRequest(same.requests, merge("request-3", [534]), 3);
	expect(other.requests).toHaveLength(2);
	expect(other.result.more?.map((item) => item.pr)).toEqual([534]);
});

test("a closed request stays closed, and an old open request no longer blocks a new one", () => {
	expect(canAnswer("open", "taken")).toBe(true);
	expect(canAnswer("taken", "done")).toBe(true);
	expect(canAnswer("done", "taken")).toBe(false);
	expect(canAnswer("refused", "done")).toBe(false);
	const first = addVoormanRequest([], request("request-1"), 0);
	const later = addVoormanRequest(
		first.requests,
		request("request-2"),
		2 * 60 * 60_000,
	);
	expect(later.requests).toHaveLength(2);
	const otherRepo = addVoormanRequest(
		first.requests,
		{
			...request("request-3"),
			target: { ...request("x").target, repo: "other/repo" },
		},
		1,
	);
	expect(otherRepo.requests).toHaveLength(2);
});
