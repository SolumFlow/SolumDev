import { afterEach, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import {
	mkdir,
	mkdtemp,
	readdir,
	readFile,
	rm,
	stat,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { safeDir } from "./account-files";
import { startChoiceSender } from "./choice-sender";
import { FixtureProposalSource } from "./fixture-proposal-source";
import { FIXTURE_PROPOSALS } from "./fixture-proposals";
import type { DecisionCommand } from "./proposal-schema";
import { CHOICE_HOLD_MS, ProposalService } from "./proposal-service";
import type { ProposalSource } from "./proposal-source";

const roots: string[] = [];
afterEach(async () => {
	await Promise.all(
		roots.splice(0).map((root) => rm(root, { recursive: true, force: true })),
	);
});

const DAY = 24 * 60 * 60 * 1000;

async function setup() {
	const root = await mkdtemp(join(tmpdir(), "proposals-"));
	roots.push(root);
	const dir = join(root, "org");
	const clock = { now: new Date(2026, 11, 20, 12).getTime() };
	const now = () => clock.now;
	const source = new FixtureProposalSource(dir, now);
	const open = () => new ProposalService(dir, source, now);
	const service = open();
	await service.list();
	const accountDir = join(dir, "fixture", "fixture");
	return { dir, accountDir, clock, source, service, open };
}

function choice(
	proposalId: string,
	decision: DecisionCommand["decision"],
	extra: Partial<DecisionCommand> = {},
): DecisionCommand {
	return {
		commandId: randomUUID(),
		proposalId,
		expectedRevision: proposalId === "stock-count-on-phone" ? 2 : 1,
		generation: 1,
		decision,
		...extra,
	};
}

const BIKE = "loan-bike-returns";
const REPAIR = "uncollected-repair-reminder";
const STOCK = "stock-count-on-phone";

test("one parked, one declined and one plan stay that way after a restart", async () => {
	const { service, open, source, clock } = await setup();

	await service.decide(choice(BIKE, "later", { revisitAt: "2027-01-19" }));
	await service.decide(choice(REPAIR, "decline", { reason: "Not now" }));
	await service.decide(choice(STOCK, "plan"));

	const states = async () =>
		Object.fromEntries(
			(await open().list()).proposals.map((listed) => [
				listed.proposal.proposalId,
				listed.state,
			]),
		);
	expect(await states()).toEqual({
		[BIKE]: "later",
		[REPAIR]: "decline",
		[STOCK]: "plan",
	});
	expect((await source.state()).planOrders).toEqual([
		{ orderId: `plan-${STOCK}-2`, proposalId: STOCK },
	]);

	clock.now += 31 * DAY;
	expect((await states())[BIKE]).toBe("open");
	expect((await states())[REPAIR]).toBe("decline");
});

test("a double click and a second window with the same choice give one plan order", async () => {
	const { service, open, source } = await setup();
	const command = choice(BIKE, "plan");

	const results = await Promise.all([
		service.decide(command),
		service.decide(command),
		open().decide(choice(BIKE, "plan")),
	]);

	expect(
		results.every((result) =>
			["confirmed", "already_decided"].includes(result.kind),
		),
	).toBe(true);
	expect((await source.state()).planOrders).toHaveLength(1);
	expect((await service.list()).proposals[0]?.pending).toBeNull();
});

test("a second window with another choice sees the decision that was made", async () => {
	const { service, open } = await setup();

	await service.decide(choice(BIKE, "decline"));
	const second = await open().decide(choice(BIKE, "plan"));

	expect(second).toMatchObject({
		kind: "already_decided",
		proposal: { decision: "decline" },
	});
});

test("an old revision is refused with the new one, and nothing waits", async () => {
	const { service, source } = await setup();
	const command = choice(BIKE, "plan");
	await source.replaceProposals([
		{ ...FIXTURE_PROPOSALS[0], revision: 2, changes: "Smaller" },
	]);

	expect(await service.decide(command)).toMatchObject({
		kind: "stale_revision",
		proposal: { revision: 2, changes: "Smaller" },
	});
	const { proposals } = await service.list();
	expect(proposals[0]).toMatchObject({ state: "open", pending: null });
	expect((await source.state()).planOrders).toEqual([]);
});

test("a lost answer stays unconfirmed, cannot change, and settles once", async () => {
	const { service, open, source } = await setup();
	source.fault = "answer-lost";
	const command = choice(BIKE, "plan");

	expect(await service.decide(command)).toMatchObject({
		kind: "pending",
		why: "no_answer",
		pending: { mayChange: false },
	});
	expect(await service.decide(choice(BIKE, "decline"))).toMatchObject({
		kind: "other_choice_waits",
		pending: { decision: "plan" },
	});
	expect(await service.withdrawPending(BIKE)).toBe(false);

	source.fault = null;
	expect(await open().retryPending()).toMatchObject([
		{ proposalId: BIKE, result: { kind: "confirmed" } },
	]);
	expect((await source.state()).planOrders).toHaveLength(1);
	expect(await service.retryPending()).toEqual([]);
});

test("the list settles a choice that did arrive", async () => {
	const { service, source } = await setup();
	source.fault = "answer-lost";
	await service.decide(choice(BIKE, "plan"));
	source.fault = null;

	expect((await service.list()).proposals[0]).toMatchObject({
		state: "plan",
		pending: null,
	});
});

test("offline the user may change their mind, and only the last choice goes out", async () => {
	const { service, open, source } = await setup();
	source.fault = "offline";

	await service.decide(choice(BIKE, "plan"));
	expect(await service.decide(choice(BIKE, "decline"))).toMatchObject({
		kind: "pending",
		why: "not_sent",
		pending: { decision: "decline", mayChange: true },
	});
	const offline = await open().list();
	expect(offline).toMatchObject({ reachable: false, allowed: true });
	expect(offline.proposals[0]).toMatchObject({
		state: "open",
		pending: { decision: "decline" },
	});

	source.fault = null;
	await service.retryPending();
	expect((await service.list()).proposals[0]?.state).toBe("decline");
	expect((await source.state()).planOrders).toEqual([]);
});

test("a held choice goes out only after its hold, and can be undone before", async () => {
	const { service, source, clock } = await setup();

	expect(
		await service.decide(choice(BIKE, "plan"), { send: false }),
	).toMatchObject({ kind: "pending", why: "held" });
	expect(await service.withdrawPending(BIKE)).toBe(true);
	await service.retryPending();
	expect((await source.state()).planOrders).toEqual([]);

	await service.decide(choice(BIKE, "plan"), { send: false });
	await service.retryPending();
	expect((await source.state()).planOrders).toEqual([]);

	clock.now += CHOICE_HOLD_MS;
	await service.retryPending();
	expect((await source.state()).planOrders).toHaveLength(1);
});

test("a choice that waits after a restart is sent with no window open", async () => {
	const { service, open, source, clock } = await setup();
	await service.decide(choice(BIKE, "plan"), { send: false });
	clock.now += CHOICE_HOLD_MS;

	let sent = 0;
	const done = new Promise<void>((resolve) => {
		startChoiceSender({
			open: async () => open(),
			now: () => clock.now,
			onSent: () => {
				sent += 1;
			},
			schedule: (run) => {
				void run().then(resolve);
				return () => {};
			},
		});
	});
	await done;

	expect(sent).toBe(1);
	expect((await source.state()).planOrders).toHaveLength(1);
	expect(await open().nextAttemptAt(30_000)).toBeNull();
});

test("the same choice on a new revision replaces the one that waits for the old", async () => {
	const { service, source } = await setup();
	await service.decide(choice(BIKE, "plan"), { send: false });
	await source.replaceProposals([
		{ ...FIXTURE_PROPOSALS[0], revision: 2, changes: "Smaller" },
	]);
	await service.list();

	expect(
		await service.decide(choice(BIKE, "plan", { expectedRevision: 2 })),
	).toMatchObject({ kind: "confirmed", proposal: { revision: 2 } });
});

test("an attempt that a crash cut off counts as possibly arrived", async () => {
	const { service, open, accountDir } = await setup();
	await service.decide(choice(BIKE, "plan"), { send: false });
	const path = join(accountDir, "decisions.json");
	const file = JSON.parse(await readFile(path, "utf8"));
	file.pending[0].inFlight = ["attempt-before-the-crash"];
	await writeFile(path, JSON.stringify(file));

	expect(await open().withdrawPending(BIKE)).toBe(false);
});

test("an unreadable choices file is kept, reported until seen, and not sent", async () => {
	const { service, open, source, accountDir } = await setup();
	await service.decide(choice(BIKE, "plan"), { send: false });
	await writeFile(join(accountDir, "decisions.json"), "{ broken");

	expect(await open().retryPending()).toEqual([]);
	expect((await service.list()).choicesLost).toBe(true);
	expect((await source.state()).planOrders).toEqual([]);
	const copy = (await readdir(accountDir)).find((name) =>
		name.endsWith(".broken"),
	);
	expect(await readFile(join(accountDir, copy ?? ""), "utf8")).toBe("{ broken");

	await service.acknowledgeLostChoices();
	expect((await service.list()).choicesLost).toBe(false);
});

test("withdrawn access wipes the cards and the waiting choices", async () => {
	const { service, source, accountDir } = await setup();
	source.fault = "offline";
	await service.decide(choice(BIKE, "plan"));
	source.fault = "no-access";

	expect(await service.list()).toMatchObject({ allowed: false, proposals: [] });
	expect(await readdir(accountDir)).toEqual([]);
});

test("someone who may only read keeps the card and cannot decide", async () => {
	const { service, source } = await setup();
	const command = choice(BIKE, "plan");
	await source.replaceProposals([
		{ ...FIXTURE_PROPOSALS[0], canDecide: false },
	]);

	expect(await service.decide(command)).toMatchObject({
		kind: "forbidden",
		proposal: { proposalId: BIKE, canDecide: false },
	});
	expect((await service.list()).proposals[0]).toMatchObject({
		state: "open",
		pending: null,
	});
	expect((await source.state()).planOrders).toEqual([]);
});

test("a list that started before the answer does not put the card back to open", async () => {
	const { dir, clock, source } = await setup();
	let release = () => {};
	const held = new Promise<void>((done) => {
		release = done;
	});
	const slow: ProposalSource = {
		name: "fixture",
		accountId: "fixture",
		list: async () => {
			const read = await source.list();
			await held;
			return read;
		},
		decide: (command) => source.decide(command),
	};
	const now = () => clock.now;
	const listing = new ProposalService(dir, slow, now).list();
	await new Promise((done) => setTimeout(done, 5));
	clock.now += 1;
	await new ProposalService(dir, source, now).decide(choice(BIKE, "plan"));
	release();

	expect((await listing).proposals[0]?.state).toBe("plan");
});

test("a waiting fixture choice is not offered to another source", async () => {
	const { dir, service, source } = await setup();
	source.fault = "offline";
	await service.decide(choice(BIKE, "plan"));
	let calls = 0;
	const real: ProposalSource = {
		name: "solumflow",
		accountId: "fixture",
		list: async () => ({
			kind: "ok",
			proposals: [],
			dropped: 0,
			lastRoundAt: null,
		}),
		decide: async () => {
			calls += 1;
			return { kind: "gone" };
		},
	};

	expect(await new ProposalService(dir, real).retryPending()).toEqual([]);
	expect(calls).toBe(0);
});

test("only the owner can read the files, and an account cannot leave its folder", async () => {
	const { dir, accountDir } = await setup();
	await mkdir(dir, { recursive: true });

	expect((await stat(accountDir)).mode & 0o777).toBe(0o700);
	expect((await stat(join(accountDir, "cards.json"))).mode & 0o777).toBe(0o600);
	expect(() => safeDir(dir, "solumflow", "../../elsewhere")).toThrow();
	expect(() => safeDir(dir, "")).toThrow();
});
