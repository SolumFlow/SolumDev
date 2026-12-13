import { assignmentIdOf, ensureAssignment } from "./assignments";
import {
	addCommand,
	applyCommand,
	pendingCommands,
	readControls,
} from "./command-inbox";
import {
	acquireLease,
	heartbeat,
	LeaseLostError,
	readLease,
	withLease,
} from "./coordinator-lease";
import type { PlannerDatabase } from "./planner-database";
import {
	migratePlannerDatabase,
	PLANNER_SCHEMA_VERSION,
	PlannerSchemaTooNewError,
	readSchemaVersion,
} from "./planner-migrations";
import { insertReservation, liveReservations } from "./reservations";

type Open = () => Promise<PlannerDatabase>;
type Check = (ok: boolean, what: string) => void;

const holder = (name: string) => ({
	holder: name,
	pid: 1,
	organizationId: "org",
	mode: "simulation",
});

/**
 * The store behaviour both drivers must share. The Bun suite and the Node suite (the real
 * better-sqlite3 driver) each run every case, so the host and the simulation never differ.
 */
export const STORE_CASES: Record<
	string,
	(open: Open, check: Check) => Promise<void>
> = {
	"two hosts migrating at once end on one schema version": async (
		open,
		check,
	) => {
		const [a, b] = [await open(), await open()];
		migratePlannerDatabase(a, 1);
		migratePlannerDatabase(b, 2);
		check(
			readSchemaVersion(a) === PLANNER_SCHEMA_VERSION,
			"version after migrating",
		);
		b.prepare("UPDATE schema_version SET version = ? WHERE id = 1").run(
			PLANNER_SCHEMA_VERSION + 1,
		);
		let refused = false;
		try {
			migratePlannerDatabase(a, 3);
		} catch (error) {
			refused = error instanceof PlannerSchemaTooNewError;
		}
		check(refused, "a newer schema stops an older planner");
		a.close();
		b.close();
	},

	"a second live reservation of one phase fails, manual and automatic alike":
		async (open, check) => {
			const db = await open();
			migratePlannerDatabase(db, 1);
			const base = {
				projectId: "p",
				planId: "P",
				phaseId: "F3",
				nextCheckAt: 0,
				files: ["a.ts"],
				category: null,
			};
			const first = insertReservation(db, { ...base, owner: "manual" }, 1);
			const second = insertReservation(db, { ...base, owner: "auto" }, 2);
			check(first.created && !second.created, "only the first is created");
			check(
				second.reservation.owner === "manual",
				"the holder is the manual one",
			);
			let unique = false;
			try {
				db.prepare(
					"INSERT INTO reservations (project_id, plan_id, phase_id, owner, next_check_at, state, created_at, updated_at) VALUES ('p', 'P', 'F3', 'auto', 0, 'active', 0, 0)",
				).run();
			} catch {
				unique = true;
			}
			check(unique, "the unique index refuses a raw second insert");
			check(liveReservations(db).length === 1, "one live reservation");
			db.close();
		},

	"two coordinators at once give one holder, an expired lease is taken over with a new generation":
		async (open, check) => {
			const [a, b] = [await open(), await open()];
			migratePlannerDatabase(a, 0);
			const ga = acquireLease(a, holder("a"), 1_000, 5_000);
			const gb = acquireLease(b, holder("b"), 1_000, 5_000);
			check(ga === 1 && gb === null, "one holder");
			const taken = acquireLease(b, holder("b"), 7_000, 5_000);
			check(taken === 2, "takeover raises the generation");
			let lost = false;
			try {
				withLease(a, "a", 1, 7_001, () =>
					a.prepare("UPDATE controls SET emergency_stop = 1").run(),
				);
			} catch (error) {
				lost = error instanceof LeaseLostError;
			}
			check(lost, "the old holder can write nothing");
			check(
				!heartbeat(a, "a", 1, 7_002, 5_000),
				"the old holder's heartbeat fails",
			);
			check(
				readControls(b).emergencyStop === false,
				"nothing of the old holder landed",
			);
			check(readLease(b)?.holder === "b", "b holds it");
			a.close();
			b.close();
		},

	"a round longer than the lease writes nothing more": async (open, check) => {
		const db = await open();
		migratePlannerDatabase(db, 0);
		const generation = acquireLease(db, holder("a"), 0, 5_000) as number;
		let lost = false;
		try {
			withLease(db, "a", generation, 6_000, () => {});
		} catch (error) {
			lost = error instanceof LeaseLostError;
		}
		check(lost, "an expired lease cannot write even without a new holder");
		db.close();
	},

	"a holder whose process is gone is replaced at once, a live one is not":
		async (open, check) => {
			const db = await open();
			migratePlannerDatabase(db, 0);
			const first = acquireLease(db, holder("a"), 0, 5_000) as number;
			check(
				acquireLease(db, holder("b"), 1_000, 5_000, () => false) === null,
				"a live holder keeps its lease",
			);
			const taken = acquireLease(
				db,
				holder("b"),
				1_000,
				5_000,
				(current) => current.holder === "a",
			);
			check(
				taken === first + 1,
				"the gone holder is replaced with a new generation",
			);
			check(readLease(db)?.holder === "b", "b holds it");
			db.close();
		},

	"the same choice twice gives one row": async (open, check) => {
		const db = await open();
		migratePlannerDatabase(db, 0);
		const origin = { organizationId: "org", hostId: "h", projectId: "p" };
		const one = await addCommand(
			db,
			{ dedupeKey: "k-1", command: { kind: "new-starts-pause" }, origin },
			1,
		);
		const two = await addCommand(
			db,
			{ dedupeKey: "k-1", command: { kind: "new-starts-pause" }, origin },
			2,
		);
		check(one.id === two.id && pendingCommands(db).length === 1, "one row");
		const generation = acquireLease(db, holder("a"), 3, 5_000) as number;
		withLease(db, "a", generation, 4, () => {
			for (const row of pendingCommands(db)) applyCommand(db, row, 4);
		});
		check(readControls(db).newStartsPaused, "applied");
		check(pendingCommands(db).length === 0, "nothing pending");
		db.close();
	},

	"a repeated assignment keeps its id": async (open, check) => {
		const db = await open();
		migratePlannerDatabase(db, 0);
		const { reservation } = insertReservation(
			db,
			{
				projectId: "p",
				planId: "P",
				phaseId: "F3",
				owner: "auto",
				nextCheckAt: 0,
				files: ["a.ts", "../x"],
				category: "finish",
			},
			1,
		);
		const input = {
			reservationId: reservation.id,
			projectId: "p",
			planId: "P",
			phaseId: "F3",
			kind: "start" as const,
			workspaceId: null,
			files: ["a.ts", "../x"],
			tests: [],
		};
		const first = ensureAssignment(db, input, 1);
		const again = ensureAssignment(db, input, 2);
		check(first.id === again.id, "same id");
		check(
			first.id === assignmentIdOf("p", "P", "F3", reservation.id),
			"id from the keys",
		);
		check(
			JSON.stringify(first.allowedFiles) === '["a.ts"]',
			"a path outside the workspace is dropped",
		);
		check(!first.goal.includes("../x"), "the goal holds ids only");
		db.close();
	},
};
