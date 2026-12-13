import type { Notification } from "../store/outbox";
import type { PlannerDatabase } from "../store/planner-database";

/**
 * The one channel of this build. It delivers into planner.db itself, so delivering and
 * marking happen in one transaction and every notification is delivered exactly once.
 */
export function deliverLocally(
	db: PlannerDatabase,
	notification: Notification,
	now: number,
): boolean {
	const inserted = db
		.prepare(
			"INSERT INTO local_notifications (notification_id, delivered_at) VALUES (?, ?) ON CONFLICT (notification_id) DO NOTHING",
		)
		.run(notification.id, now);
	db.prepare(
		"UPDATE outbox SET delivered_at = ? WHERE id = ? AND delivered_at IS NULL",
	).run(now, notification.id);
	return Number(inserted.changes) > 0;
}

export function localDeliveryCount(db: PlannerDatabase, id: string): number {
	return Number(
		db
			.prepare(
				"SELECT COUNT(*) AS n FROM local_notifications WHERE notification_id = ?",
			)
			.get(id)?.n ?? 0,
	);
}
