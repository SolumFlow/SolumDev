import { createHash } from "node:crypto";
import {
	jsonOrNull,
	num,
	type PlannerDatabase,
	type Row,
	str,
} from "./planner-database";

export const NOTIFICATION_KINDS = [
	"check-stuck",
	"check-failed",
	"incident",
	"repair-decision",
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

export interface Notification {
	id: string;
	projectId: string;
	kind: NotificationKind;
	subject: string;
	headSha: string | null;
	occurrence: number;
	isAction: boolean;
	params: Record<string, string | number | boolean | null | number[]>;
	createdAt: number;
	deliveredAt: number | null;
	readAt: number | null;
}

/** The same problem on the same head in the same occurrence always gets the same id. */
export function notificationIdOf(
	kind: NotificationKind,
	subject: string,
	headSha: string | null,
	occurrence: number,
): string {
	const hash = createHash("sha256")
		.update(`${kind}/${subject}/${headSha ?? "-"}/${occurrence}`)
		.digest("hex")
		.slice(0, 24);
	return `ntf_${hash}`;
}

const toNotification = (row: Row): Notification => ({
	id: str(row.id) ?? "",
	projectId: str(row.project_id) ?? "",
	kind: (str(row.kind) ?? "incident") as NotificationKind,
	subject: str(row.subject) ?? "",
	headSha: str(row.head_sha),
	occurrence: num(row.occurrence) ?? 1,
	isAction: num(row.is_action) === 1,
	params: jsonOrNull(row.params) ?? {},
	createdAt: num(row.created_at) ?? 0,
	deliveredAt: num(row.delivered_at),
	readAt: num(row.read_at),
});

/** Call inside the lease transaction that also writes the event, so both land or neither. */
export function recordNotification(
	db: PlannerDatabase,
	input: Omit<Notification, "id" | "createdAt" | "deliveredAt" | "readAt">,
	now: number,
): { id: string; created: boolean } {
	const id = notificationIdOf(
		input.kind,
		input.subject,
		input.headSha,
		input.occurrence,
	);
	const result = db
		.prepare(
			"INSERT INTO outbox (id, project_id, kind, subject, head_sha, occurrence, is_action, params, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING",
		)
		.run(
			id,
			input.projectId,
			input.kind,
			input.subject,
			input.headSha,
			input.occurrence,
			input.isAction ? 1 : 0,
			JSON.stringify(input.params),
			now,
		);
	return { id, created: Number(result.changes) > 0 };
}

export function undeliveredNotifications(db: PlannerDatabase): Notification[] {
	return db
		.prepare(
			"SELECT * FROM outbox WHERE delivered_at IS NULL ORDER BY created_at, id",
		)
		.all()
		.map(toNotification);
}

export function listNotifications(
	db: PlannerDatabase,
	limit = 50,
): Notification[] {
	return db
		.prepare("SELECT * FROM outbox ORDER BY created_at DESC, id LIMIT ?")
		.all(limit)
		.map(toNotification);
}

/** Reading is separate from delivery: a delivered notification stays unread until someone reads it. */
export function markNotificationRead(
	db: PlannerDatabase,
	id: string,
	now: number,
): boolean {
	const result = db
		.prepare("UPDATE outbox SET read_at = ? WHERE id = ? AND read_at IS NULL")
		.run(now, id);
	return Number(result.changes) > 0;
}
