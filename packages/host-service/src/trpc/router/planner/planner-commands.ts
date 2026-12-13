import { TRPCError } from "@trpc/server";
import { z } from "zod";
import type { PlannerHandle } from "../../../planner/coordinator/start-planner";
import {
	addCommand,
	type PlannerCommand,
	plannerCommandSchema,
} from "../../../planner/store/command-inbox";
import { readLease } from "../../../planner/store/coordinator-lease";
import { markNotificationRead } from "../../../planner/store/outbox";

export const dedupeKeySchema = z.string().trim().min(8).max(100);

/** Every choice except the emergency stop, which has its own mutation with a confirmation. */
export const boardCommandSchema = plannerCommandSchema.refine(
	(command) =>
		command.kind !== "emergency-stop-on" &&
		command.kind !== "emergency-stop-off",
	{ message: "Use planner.emergencyStop" },
);

export type CommandAnswer =
	| { accepted: false; reason: "planner-off" }
	| {
			accepted: true;
			id: number;
			duplicate: boolean;
			applied: boolean;
			coordinatorRunning: boolean;
	  };

export function projectOfCommand(command: PlannerCommand): string | null {
	const key =
		"phaseKey" in command
			? command.phaseKey
			: "planKey" in command
				? command.planKey
				: null;
	return key ? (key.split("/")[0] ?? null) : null;
}

/**
 * Writes a choice in the inbox. A key that names a project must name one of this host's
 * planner projects; in the simulation those are simulation projects only.
 */
export async function acceptPlannerCommand(args: {
	planner: PlannerHandle | undefined;
	command: PlannerCommand;
	dedupeKey: string;
	organizationId: string;
	now: number;
	onChanged: (projectIds: string[]) => void;
}): Promise<CommandAnswer> {
	const { planner, command } = args;
	await planner?.ready;
	const db = planner?.db ?? null;
	if (!planner || !db || planner.mode === "off")
		return { accepted: false, reason: "planner-off" };
	const projectId = projectOfCommand(command);
	if (projectId !== null && !planner.projectIds.includes(projectId)) {
		throw new TRPCError({
			code: "BAD_REQUEST",
			message: `${projectId} is not a planner project of this host`,
		});
	}
	const existed =
		db
			.prepare("SELECT 1 AS found FROM command_inbox WHERE dedupe_key = ?")
			.get(args.dedupeKey) !== undefined;
	const row = await addCommand(
		db,
		{
			dedupeKey: args.dedupeKey,
			command,
			origin: {
				organizationId: args.organizationId,
				hostId: planner.holder,
				projectId,
			},
		},
		args.now,
	);
	const lease = readLease(db);
	const coordinatorRunning = lease !== null && lease.expiresAt > args.now;
	if (lease?.holder === planner.holder)
		void planner.coordinator?.requestRound();
	args.onChanged(projectId ? [projectId] : [...planner.projectIds]);
	return {
		accepted: true,
		id: row.id,
		duplicate: existed,
		applied: row.appliedAt !== null,
		coordinatorRunning,
	};
}

export async function readNotification(args: {
	planner: PlannerHandle | undefined;
	id: string;
	now: number;
}): Promise<{ marked: boolean }> {
	await args.planner?.ready;
	const db = args.planner?.db ?? null;
	if (!db) return { marked: false };
	return { marked: markNotificationRead(db, args.id, args.now) };
}
