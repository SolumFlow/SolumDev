import { z } from "zod";
import {
	immediate,
	isBusyError,
	jsonOrNull,
	num,
	type PlannerDatabase,
	str,
} from "./planner-database";
import { releaseReservationByKey } from "./reservations";

const key = z.string().trim().min(3).max(620);

/** Each of Tim's choices, strictly shaped by kind. */
export const plannerCommandSchema = z.discriminatedUnion("kind", [
	z.object({ kind: z.literal("priority-give"), phaseKey: key }),
	z.object({ kind: z.literal("priority-withdraw"), phaseKey: key }),
	z.object({ kind: z.literal("plan-pause"), planKey: key }),
	z.object({ kind: z.literal("plan-resume"), planKey: key }),
	z.object({ kind: z.literal("new-starts-pause") }),
	z.object({ kind: z.literal("new-starts-resume") }),
	z.object({ kind: z.literal("reassess") }),
	z.object({ kind: z.literal("emergency-stop-on") }),
	z.object({ kind: z.literal("emergency-stop-off") }),
	z.object({
		kind: z.literal("reservation-release"),
		phaseKey: key,
		confirmed: z.literal(true),
	}),
]);
export type PlannerCommand = z.infer<typeof plannerCommandSchema>;
export type PlannerCommandKind = PlannerCommand["kind"];

export interface CommandOrigin {
	organizationId: string | null;
	hostId: string | null;
	projectId: string | null;
}

export interface InboxRow {
	id: number;
	dedupeKey: string;
	command: PlannerCommand;
	origin: CommandOrigin;
	receivedAt: number;
	appliedAt: number | null;
	result: string | null;
}

const toRow = (row: Record<string, unknown>): InboxRow => ({
	id: Number(row.id),
	dedupeKey: String(row.dedupe_key),
	command: jsonOrNull<PlannerCommand>(row.payload as string) as PlannerCommand,
	origin: {
		organizationId: str(row.organization_id as string | null),
		hostId: str(row.host_id as string | null),
		projectId: str(row.project_id as string | null),
	},
	receivedAt: Number(row.received_at),
	appliedAt: num(row.applied_at as number | null),
	result: str(row.result as string | null),
});

/**
 * The one table every host may write. The app makes the dedupe key, so a second
 * click or window adds nothing. Returns the row as it stands.
 */
export async function addCommand(
	db: PlannerDatabase,
	input: { dedupeKey: string; command: PlannerCommand; origin: CommandOrigin },
	now: number,
	retries = 3,
): Promise<InboxRow> {
	for (let attempt = 0; ; attempt += 1) {
		try {
			return immediate(db, () => {
				db.prepare(
					"INSERT INTO command_inbox (dedupe_key, kind, payload, organization_id, host_id, project_id, received_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (dedupe_key) DO NOTHING",
				).run(
					input.dedupeKey,
					input.command.kind,
					JSON.stringify(input.command),
					input.origin.organizationId,
					input.origin.hostId,
					input.origin.projectId,
					now,
				);
				const row = db
					.prepare("SELECT * FROM command_inbox WHERE dedupe_key = ?")
					.get(input.dedupeKey);
				return toRow(row as Record<string, unknown>);
			});
		} catch (error) {
			if (!isBusyError(error) || attempt >= retries) throw error;
			await new Promise((resolve) => setTimeout(resolve, 50 * (attempt + 1)));
		}
	}
}

export function pendingCommands(db: PlannerDatabase): InboxRow[] {
	return db
		.prepare("SELECT * FROM command_inbox WHERE applied_at IS NULL ORDER BY id")
		.all()
		.map((row) => toRow(row as Record<string, unknown>));
}

export function recentCommands(db: PlannerDatabase, limit = 20): InboxRow[] {
	return db
		.prepare("SELECT * FROM command_inbox ORDER BY id DESC LIMIT ?")
		.all(limit)
		.map((row) => toRow(row as Record<string, unknown>));
}

export interface PlannerControlsRow {
	emergencyStop: boolean;
	newStartsPaused: boolean;
	pausedPlans: Set<string>;
	priority: Map<string, number>;
}

export function readControls(db: PlannerDatabase): PlannerControlsRow {
	const row = db.prepare("SELECT * FROM controls WHERE id = 1").get();
	return {
		emergencyStop: num(row?.emergency_stop) === 1,
		newStartsPaused: num(row?.new_starts_paused) === 1,
		pausedPlans: new Set(
			db
				.prepare("SELECT plan_key FROM plan_pauses")
				.all()
				.map((item) => String(item.plan_key)),
		),
		priority: new Map(
			db
				.prepare("SELECT phase_key, rank FROM priorities")
				.all()
				.map((item) => [String(item.phase_key), Number(item.rank)]),
		),
	};
}

/**
 * True when the stop is on, or asked for and not yet applied. Read right before anything
 * is handed to the executor, so a stop in the middle of a round still holds.
 */
export function emergencyStopRequested(db: PlannerDatabase): boolean {
	if (readControls(db).emergencyStop) return true;
	const last = db
		.prepare(
			"SELECT kind FROM command_inbox WHERE applied_at IS NULL AND kind IN ('emergency-stop-on', 'emergency-stop-off') ORDER BY id DESC LIMIT 1",
		)
		.get();
	return last?.kind === "emergency-stop-on";
}

/** Applies one choice; call inside the holder's lease transaction. */
export function applyCommand(
	db: PlannerDatabase,
	row: InboxRow,
	now: number,
): string {
	const { command } = row;
	const setControl = (
		column: "emergency_stop" | "new_starts_paused",
		on: boolean,
	) =>
		db
			.prepare(`UPDATE controls SET ${column} = ?, updated_at = ? WHERE id = 1`)
			.run(on ? 1 : 0, now);
	let result = "applied";
	switch (command.kind) {
		case "priority-give":
			db.prepare(
				"INSERT INTO priorities (phase_key, rank, set_at) VALUES (?, 1, ?) ON CONFLICT (phase_key) DO UPDATE SET rank = 1, set_at = excluded.set_at",
			).run(command.phaseKey, now);
			break;
		case "priority-withdraw":
			db.prepare("DELETE FROM priorities WHERE phase_key = ?").run(
				command.phaseKey,
			);
			break;
		case "plan-pause":
			db.prepare(
				"INSERT INTO plan_pauses (plan_key, paused_at) VALUES (?, ?) ON CONFLICT (plan_key) DO NOTHING",
			).run(command.planKey, now);
			break;
		case "plan-resume":
			db.prepare("DELETE FROM plan_pauses WHERE plan_key = ?").run(
				command.planKey,
			);
			break;
		case "new-starts-pause":
			setControl("new_starts_paused", true);
			break;
		case "new-starts-resume":
			setControl("new_starts_paused", false);
			break;
		case "emergency-stop-on":
			setControl("emergency_stop", true);
			break;
		case "emergency-stop-off":
			setControl("emergency_stop", false);
			break;
		case "reassess":
			break;
		case "reservation-release":
			result = releaseReservationByKey(
				db,
				command.phaseKey,
				"released-by-tim",
				now,
			)
				? "applied"
				: "no-reservation";
			break;
	}
	db.prepare(
		"UPDATE command_inbox SET applied_at = ?, result = ? WHERE id = ?",
	).run(now, result, row.id);
	return result;
}
