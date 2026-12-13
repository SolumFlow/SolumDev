import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import type { HostDb } from "../../db/index.ts";
import { readLease } from "../store/coordinator-lease.ts";
import { openNodePlannerDatabase } from "../store/open-node-planner-database.ts";
import { startPlanner } from "./start-planner.ts";

let root = "";
let n = 0;

/** A host that has no project linked: the planner then reads nothing. */
const hostWithoutProjects = {
	select: () => ({ from: () => ({ all: () => [] }) }),
} as unknown as HostDb;

async function planner(env: Record<string, string> = {}, settings?: string) {
	n += 1;
	const home = join(root, `home-${n}`);
	if (settings !== undefined) {
		await mkdir(join(home, "planner"), { recursive: true });
		await writeFile(join(home, "planner", "planner.json"), settings);
	}
	const handle = startPlanner({
		hostDb: hostWithoutProjects,
		terminalAgentStore: { getChatOrTerminalAgent: () => undefined },
		organizationId: "org",
		appHomeDir: home,
		env,
	});
	await handle.ready;
	return handle;
}

before(async () => {
	root = await mkdtemp(join(tmpdir(), "planner-mode-"));
});
after(() => rm(root, { recursive: true, force: true }));

test("off opens nothing; read-only starts a coordinator without a restart, and off again leaves none behind", async () => {
	const handle = await planner();
	assert.equal(handle.mode, "off");
	assert.equal(handle.db, null);

	assert.deepEqual(await handle.setMode("read-only"), {
		changed: true,
		mode: "read-only",
	});
	assert.notEqual(handle.coordinator, null);
	await handle.coordinator?.requestRound();
	assert.equal(
		JSON.parse(await readFile(handle.paths.configFile, "utf8")).mode,
		"read-only",
	);
	assert.deepEqual(await handle.setMode("read-only"), {
		changed: false,
		mode: "read-only",
	});

	assert.deepEqual(await handle.setMode("off"), { changed: true, mode: "off" });
	assert.equal(handle.coordinator, null);
	assert.equal(handle.db, null);
	const db = await openNodePlannerDatabase(handle.paths.db);
	try {
		const lease = readLease(db);
		assert.equal(lease === null || lease.expiresAt <= Date.now(), true);
		const count = (table: string) =>
			(db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number })
				.n;
		assert.equal(count("reservations"), 0);
		assert.equal(count("assignments"), 0);
	} finally {
		db.close();
	}
	await handle.stop();
});

test("the other settings in planner.json stay when the mode changes", async () => {
	const handle = await planner({}, '{"mode":"off","maxOwnTotal":3}\n');
	await handle.setMode("read-only");
	assert.deepEqual(
		JSON.parse(await readFile(handle.paths.configFile, "utf8")),
		{
			mode: "read-only",
			maxOwnTotal: 3,
		},
	);
	assert.equal(handle.config?.maxOwnTotal, 3);
	await handle.stop();
});

test("a mode the environment names is not the app's to change", async () => {
	const handle = await planner({ PLANNER_MODE: "read-only" });
	assert.deepEqual(await handle.setMode("off"), {
		refused: "pinned-by-environment",
	});
	assert.equal(handle.mode, "read-only");
	await handle.stop();
});

test("the simulation is set in the file only", async () => {
	const handle = await planner({}, '{"mode":"simulation"}\n');
	assert.deepEqual(await handle.setMode("off"), { refused: "simulation" });
	assert.equal(handle.mode, "simulation");
	await handle.stop();
});

test("a planner.json that cannot be read is left as it is", async () => {
	const handle = await planner({}, "{ not json");
	assert.equal(handle.mode, "off");
	assert.deepEqual(await handle.setMode("read-only"), {
		refused: "config-unreadable",
	});
	assert.equal(await readFile(handle.paths.configFile, "utf8"), "{ not json");
	await handle.stop();
});
