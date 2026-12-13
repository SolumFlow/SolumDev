import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { SessionRow } from "../../../SessionsPane/utils/deriveSessionRows";
import type { SessionTone } from "../../../SessionsPane/utils/sessionTone";
import type { ModelPhase } from "../buildForYouModel";

export interface ChangeSnapshot {
	sessions: ReadonlyArray<{
		id: string;
		name: string;
		phase: { current: number; name: string | null } | null;
		checks: ReadonlyArray<{ name: string; state: string }>;
		questions: number;
	}>;
	plans: ReadonlyArray<{
		key: string;
		title: string;
		done: ReadonlyArray<number>;
	}>;
}

export interface RecentChange {
	key: string;
	at: number;
	message: MessageDescriptor;
	/** The tint of the kind of change; without one the timeline shows it plain. */
	tone?: SessionTone;
}

export const RECENT_CHANGES_LIMIT = 6;

/** The parts of the overview whose change is worth a line. */
export function snapshotOf(
	rows: ReadonlyArray<SessionRow>,
	plans: ReadonlyArray<{
		plan: { key: string; title: string };
		phases: ReadonlyArray<Pick<ModelPhase, "n" | "state">>;
	}>,
): ChangeSnapshot {
	return {
		sessions: rows.map((row) => {
			const activity =
				row.activity && !row.activity.unreadable ? row.activity : null;
			return {
				id: row.workspaceId,
				name: row.name,
				phase: activity?.phase
					? {
							current: activity.phase.current,
							name: activity.phase.name ?? null,
						}
					: null,
				checks: Array.isArray(row.checks)
					? row.checks.map(({ name, state }) => ({ name, state }))
					: [],
				questions: row.waitingOn.kind === "questions" ? row.waitingOn.count : 0,
			};
		}),
		plans: plans.map(({ plan, phases }) => ({
			key: plan.key,
			title: plan.title,
			done: phases
				.filter((phase) => phase.state === "done")
				.map((phase) => phase.n),
		})),
	};
}

/** Lines for what changed between two snapshots; a timestamp that only moves gives none. */
export function recentChanges(
	before: ChangeSnapshot | null,
	after: ChangeSnapshot,
	at: number,
): RecentChange[] {
	if (!before) return [];
	const changes: RecentChange[] = [];
	const add = (key: string, tone: SessionTone, message: MessageDescriptor) =>
		changes.push({ key: `${key}@${at}`, at, message, tone });
	const sessionsBefore = new Map(
		before.sessions.map((session) => [session.id, session]),
	);
	for (const session of after.sessions) {
		const old = sessionsBefore.get(session.id);
		if (!old) continue;
		const { name } = session;
		const phase = session.phase;
		if (phase && phase.current !== old.phase?.current) {
			const n = phase.current;
			const phaseName = phase.name;
			add(
				`${session.id}:phase:${n}`,
				"busy",
				phaseName
					? msg({ message: `${name} started phase ${n} · ${phaseName}` })
					: msg({ message: `${name} started phase ${n}` }),
			);
		}
		const checksBefore = new Map(
			old.checks.map((check) => [check.name, check.state]),
		);
		for (const check of session.checks) {
			if (checksBefore.get(check.name) === check.state) continue;
			const checkName = check.name;
			if (check.state === "passed") {
				add(
					`${session.id}:check:${checkName}`,
					"ok",
					msg({ message: `Check ${checkName} passed in ${name}` }),
				);
			} else if (check.state === "failed") {
				add(
					`${session.id}:check:${checkName}`,
					"bad",
					msg({ message: `Check ${checkName} failed in ${name}` }),
				);
			}
		}
		if (session.questions > old.questions) {
			add(
				`${session.id}:questions`,
				"you",
				msg({ message: `Question from ${name}` }),
			);
		}
	}
	const plansBefore = new Map(before.plans.map((plan) => [plan.key, plan]));
	for (const plan of after.plans) {
		const old = plansBefore.get(plan.key);
		if (!old) continue;
		const { title } = plan;
		for (const n of plan.done) {
			if (old.done.includes(n)) continue;
			add(
				`${plan.key}:done:${n}`,
				"ok",
				msg({ message: `Plan ${title}: phase ${n} done` }),
			);
		}
	}
	return changes;
}

/** Newest first, at most {@link RECENT_CHANGES_LIMIT} lines. */
export function keepRecent(
	current: ReadonlyArray<RecentChange>,
	added: ReadonlyArray<RecentChange>,
): RecentChange[] {
	return [...added.toReversed(), ...current].slice(0, RECENT_CHANGES_LIMIT);
}
