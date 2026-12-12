import { randomUUID } from "node:crypto";
import { readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import {
	DEFAULT_LOCK_TIMING,
	withFileLock,
} from "../session-actions/actions-file";

/** One retest per project, revision and task at a time; in the git dir every worktree shares. */
export const CHECK_RETESTS_FILE = "paradev/check-retests.json";
const MAX_FILE_BYTES = 256 * 1024;
const MAX_KEPT = 100;
/** A retest that was accepted or whose outcome is unknown blocks the same retest this long. */
export const RETEST_HOLD_MS = 15 * 60_000;

const reservationSchema = z.object({
	requestId: z.string().min(8).max(100),
	task: z.string().min(1).max(60),
	commit: z.string().min(7).max(64),
	branch: z.string().max(300).nullable(),
	/** The log of the failed attempt it follows. */
	replaces: z.string().max(400),
	at: z.number(),
	/** requested: the command runs; unknown: it timed out, so nothing repeats it by itself. */
	status: z.enum(["requested", "accepted", "failed", "unknown"]),
	message: z.string().max(500).nullable(),
});

export type RetestReservation = z.infer<typeof reservationSchema>;

export function checkRetestsPath(commonGitDir: string): string {
	return join(commonGitDir, CHECK_RETESTS_FILE);
}

async function readReservationsFile(
	path: string,
): Promise<RetestReservation[] | null> {
	const info = await stat(path).catch(() => null);
	if (!info) return [];
	if (!info.isFile() || info.size > MAX_FILE_BYTES) return null;
	try {
		const parsed = z
			.object({ version: z.literal(1), retests: z.array(reservationSchema) })
			.safeParse(JSON.parse(await readFile(path, "utf8")));
		return parsed.success ? parsed.data.retests : null;
	} catch {
		return null;
	}
}

export async function readRetestReservations(
	path: string,
): Promise<RetestReservation[]> {
	return (await readReservationsFile(path)) ?? [];
}

/** The open retest of the same failed attempt, revision and task, which a new click gets back. */
export function openRetestFor(
	reservations: readonly RetestReservation[],
	target: { requestId: string; task: string; commit: string; replaces: string },
	now: number,
): RetestReservation | null {
	return (
		reservations.find((item) => item.requestId === target.requestId) ??
		reservations.find(
			(item) =>
				item.task === target.task &&
				item.commit === target.commit &&
				item.replaces === target.replaces &&
				item.status !== "failed" &&
				now - item.at < RETEST_HOLD_MS,
		) ??
		null
	);
}

/** Changes the reservations under a lock and keeps the newest. */
export async function updateRetestReservations<T>(
	path: string,
	change: (reservations: RetestReservation[]) => {
		reservations: RetestReservation[];
		result: T;
	},
): Promise<T> {
	return withFileLock(
		path,
		async () => {
			let reservations = await readReservationsFile(path);
			if (reservations === null) {
				await rename(path, `${path}.broken`);
				reservations = [];
			}
			const next = change(reservations);
			const kept = [...next.reservations]
				.sort((a, b) => b.at - a.at)
				.slice(0, MAX_KEPT);
			const temp = `${path}.${randomUUID()}.tmp`;
			try {
				await writeFile(
					temp,
					`${JSON.stringify({ version: 1, retests: kept })}\n`,
				);
				await rename(temp, path);
			} catch (error) {
				await rm(temp, { force: true });
				throw error;
			}
			return next.result;
		},
		DEFAULT_LOCK_TIMING,
	);
}
