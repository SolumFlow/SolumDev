import { afterEach, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { resolveAppHomeDir } from "@superset/agent-setup/paths";
import type { HostServiceContext } from "../../../types";
import { proposalsRouter } from "./proposals";

const dirs: string[] = [];
afterEach(async () => {
	await Promise.all(
		dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
	);
});

async function setup(config: string | null) {
	const organizationId = randomUUID();
	const dir = join(resolveAppHomeDir(), "proposals", organizationId);
	dirs.push(dir);
	if (config !== null) {
		await mkdir(dir, { recursive: true });
		await writeFile(join(dir, "proposals.json"), config);
	}
	const changed: string[] = [];
	const wakes: number[] = [];
	const reads: unknown[] = [];
	const linked = { problem: null, readAt: 1, items: [] };
	const ctx = {
		linkedActions: {
			read: async (...read: unknown[]) => {
				reads.push(read);
				return linked;
			},
		},
		choiceSender: { wake: (at: number) => wakes.push(at), stop: () => {} },
		isAuthenticated: true,
		organizationId,
		eventBus: {
			broadcastProposalsChanged: (message: { organizationId: string }) =>
				changed.push(message.organizationId),
		},
	} as unknown as HostServiceContext;
	return {
		caller: proposalsRouter.createCaller(ctx),
		changed,
		linked,
		organizationId,
		reads,
		wakes,
	};
}

const plan = () => ({
	commandId: randomUUID(),
	proposalId: "loan-bike-returns",
	expectedRevision: 1,
	generation: 1,
	decision: "plan" as const,
});

test("without a file, with a broken one and without a source nothing can be decided", async () => {
	const answers: unknown[] = [];
	for (const config of [null, "{ broken", '{"mode":"write"}']) {
		const { caller } = await setup(config);
		answers.push(await caller.list());
		await expect(caller.decide({ command: plan() })).rejects.toMatchObject({
			code: "PRECONDITION_FAILED",
		});
	}

	expect(answers).toEqual([
		{ mode: "off", problem: null, list: null, linked: null },
		{ mode: "off", problem: "config-invalid", list: null, linked: null },
		{ mode: "write", problem: "source-unavailable", list: null, linked: null },
	]);
});

test("while Linear leads, its issues are listed and nothing can be decided", async () => {
	const { caller, linked, reads } = await setup(
		'{"mode":"read-only","linear":{"label":"shop-questions"}}',
	);

	expect(await caller.list({ fresh: true })).toEqual({
		mode: "read-only",
		problem: null,
		list: null,
		linked,
	} as never);
	expect(reads).toEqual([["shop-questions", { fresh: true }]]);
	await expect(caller.decide({ command: plan() })).rejects.toMatchObject({
		code: "PRECONDITION_FAILED",
	});
});

/** The context has no runtime, database or terminal: touching one would throw. */
test("a plan choice tells every window and starts nothing", async () => {
	const { caller, changed, organizationId } = await setup('{"mode":"fixture"}');
	expect((await caller.list()).list?.proposals).toHaveLength(3);

	expect(await caller.decide({ command: plan() })).toMatchObject({
		kind: "confirmed",
	});

	expect(changed).toEqual([organizationId]);
	expect((await caller.list()).list?.proposals[0]?.state).toBe("plan");
});

test("a choice that waits is planned when it is made and again by every list", async () => {
	const { caller, wakes } = await setup('{"mode":"fixture"}');
	await caller.list();
	expect(wakes).toEqual([]);

	const answer = await caller.decide({ command: plan(), send: false });
	const heldUntil = answer.kind === "pending" && answer.pending.heldUntil;
	await caller.list();

	expect(wakes).toEqual([heldUntil, heldUntil] as number[]);
});
