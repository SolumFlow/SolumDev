import type { PlannerConfig } from "../config/planner-config";
import type { PlanningSnapshot } from "../contract/parse-planning-snapshot";
import type { RoundHook } from "../coordinator/coordinator";
import { phaseKeyOf } from "../decide/live-sessions";
import type { Executor } from "../executor/executor";
import {
	ensureAssignment,
	getAssignment,
	markRegistered,
} from "../store/assignments";
import {
	openIncidentIds,
	readIncidents,
	resolveIncident,
	setDiagnosis,
	upsertIncident,
} from "../store/incidents";
import { recordNotification, undeliveredNotifications } from "../store/outbox";
import type { PlannerDatabase } from "../store/planner-database";
import { closeProblemsNotSeen, openProblem } from "../store/problems";
import { storeCheck } from "../store/pull-request-checks";
import {
	finishRepairAttempt,
	readRepairAttempts,
	startRepairAttempt,
} from "../store/repair-attempts";
import {
	insertReservation,
	markActive,
	releaseReservationByKey,
	setAssignmentOf,
} from "../store/reservations";
import {
	classifyPullRequestCheck,
	isStuck,
} from "./classify-pull-request-checks";
import { groupIncidents } from "./group-incidents";
import { deliverLocally } from "./local-notification-channel";
import { needsDecision, nextGateStep } from "./repair-gate";
import { thresholdsFrom } from "./stuck-thresholds";

/** Diagnoses are reserved under this plan id, so one incident never gets two. */
export const INCIDENT_PLAN = "incident";

type InLease = <T>(fn: () => T) => T;

/**
 * Watches every pull request in the snapshot, also in read-only, during an emergency stop
 * and with new starts paused. It records events and their notifications in one transaction
 * and then delivers what is still undelivered, also after a crash.
 */
export function monitorHook(config: PlannerConfig): RoundHook {
	return {
		run: async ({ db, now, snapshots, inLease, executor, emergencyStop }) => {
			const changed = new Set<string>();
			const diagnoses: { incidentId: string; assignmentId: string }[] = [];
			for (const snapshot of snapshots) {
				const result = inLease(() =>
					monitorProject(db, snapshot, config, now, {
						mayDiagnose: executor !== null && !emergencyStop,
						diagnosisNote:
							executor === null
								? "read-only"
								: emergencyStop
									? "emergency-stop"
									: null,
					}),
				);
				if (result.changed) changed.add(snapshot.projectId);
				diagnoses.push(...result.diagnoses);
			}
			if (executor)
				await registerDiagnoses(db, executor, diagnoses, inLease, now, config);
			deliverPending(db, inLease, now);
			return { changedProjects: [...changed] };
		},
	};
}

export function deliverPending(
	db: PlannerDatabase,
	inLease: InLease,
	now: number,
): number {
	let delivered = 0;
	for (const notification of undeliveredNotifications(db)) {
		if (inLease(() => deliverLocally(db, notification, now))) delivered += 1;
	}
	return delivered;
}

function monitorProject(
	db: PlannerDatabase,
	snapshot: PlanningSnapshot,
	config: PlannerConfig,
	now: number,
	options: { mayDiagnose: boolean; diagnosisNote: string | null },
): {
	changed: boolean;
	diagnoses: { incidentId: string; assignmentId: string }[];
} {
	const projectId = snapshot.projectId;
	const thresholds = thresholdsFrom(config);
	const tests = config.testsPerProject[projectId] ?? [];
	let changed = false;
	const stuckSeen = new Set<string>();
	const failedSeen = new Set<string>();
	const decisionSeen = new Set<string>();
	const heads = new Map<number, string | null>();

	const failed = snapshot.pullRequests.filter((pr) => pr.state === "failed");
	const groups = groupIncidents(
		projectId,
		failed.map((pr) => ({
			number: pr.number,
			headSha: pr.headSha,
			failingStep: pr.failingStep ?? null,
			errorSignature: pr.errorSignature ?? null,
			sharedInfra: pr.sharedInfra ?? null,
		})),
		openIncidentIds(db, projectId),
	);
	const inIncident = new Set(groups.flatMap((group) => group.numbers));

	for (const pr of snapshot.pullRequests) {
		heads.set(pr.number, pr.headSha);
		const classified = classifyPullRequestCheck(pr, thresholds, now);
		const stored = storeCheck(db, projectId, pr, classified, now);
		const subject = `pr-${pr.number}`;

		if (isStuck(classified.verdict)) {
			const key = `check-stuck/${projectId}/${pr.number}/${pr.headSha ?? "-"}/${classified.verdict}`;
			stuckSeen.add(key);
			const problem = openProblem(
				db,
				{ key, projectId, kind: "check-stuck", subject, headSha: pr.headSha },
				now,
			);
			if (problem.opened) {
				recordNotification(
					db,
					{
						projectId,
						kind: "check-stuck",
						subject: `${subject}/${classified.verdict}`,
						headSha: pr.headSha,
						occurrence: problem.occurrence,
						isAction: false,
						params: {
							number: pr.number,
							verdict: classified.verdict,
							waitedMinutes: Math.round((classified.waitedMs ?? 0) / 60_000),
							limitMinutes: Math.round((classified.limitMs ?? 0) / 60_000),
						},
					},
					now,
				);
				changed = true;
			}
		}

		if (pr.state === "failed" && !inIncident.has(pr.number)) {
			const key = `check-failed/${projectId}/${pr.number}/${pr.headSha ?? "-"}`;
			failedSeen.add(key);
			const problem = openProblem(
				db,
				{ key, projectId, kind: "check-failed", subject, headSha: pr.headSha },
				now,
			);
			if (problem.opened) {
				recordNotification(
					db,
					{
						projectId,
						kind: "check-failed",
						subject,
						headSha: pr.headSha,
						occurrence: problem.occurrence,
						isAction: false,
						params: { number: pr.number, failingStep: pr.failingStep ?? null },
					},
					now,
				);
				changed = true;
			}
		}

		const attempts = readRepairAttempts(db, projectId, pr.number);
		const step = nextGateStep({
			attempts,
			check: {
				headSha: pr.headSha,
				testedBaseSha: pr.testedBaseSha,
				state: pr.state,
			},
			lastFailedHeadSha: stored.lastFailedHeadSha,
			baseSha: snapshot.baseSha,
			tests,
		});
		if (step.kind === "start-attempt") {
			startRepairAttempt(db, projectId, pr.number, step, now);
			changed = true;
		} else if (step.kind === "finish-attempt") {
			finishRepairAttempt(
				db,
				projectId,
				pr.number,
				step.attempt,
				step.state,
				now,
			);
			changed = true;
		}
		if (needsDecision(readRepairAttempts(db, projectId, pr.number))) {
			const key = `repair-decision/${projectId}/${pr.number}`;
			decisionSeen.add(key);
			const problem = openProblem(
				db,
				{ key, projectId, kind: "repair-decision", subject, headSha: null },
				now,
			);
			if (problem.opened) {
				recordNotification(
					db,
					{
						projectId,
						kind: "repair-decision",
						subject,
						headSha: null,
						occurrence: problem.occurrence,
						isAction: true,
						params: { number: pr.number, failedAttempts: 2 },
					},
					now,
				);
				changed = true;
			}
		}
	}

	const diagnoses: { incidentId: string; assignmentId: string }[] = [];
	const active = new Set<string>();
	for (const group of groups) {
		active.add(group.id);
		const { incident, opened } = upsertIncident(
			db,
			projectId,
			group,
			heads,
			now,
		);
		if (opened) {
			recordNotification(
				db,
				{
					projectId,
					kind: "incident",
					subject: incident.id,
					headSha: null,
					occurrence: incident.occurrence,
					isAction: false,
					params: {
						failingStep: group.failingStep,
						numbers: incident.numbers,
						cause: "unknown",
					},
				},
				now,
			);
		}
		changed = true;
		if (incident.diagnosisAssignmentId) continue;
		if (!options.mayDiagnose) {
			setDiagnosis(db, incident.id, null, options.diagnosisNote, now);
			continue;
		}
		const { reservation } = insertReservation(
			db,
			{
				projectId,
				planId: INCIDENT_PLAN,
				phaseId: incident.id,
				owner: "auto",
				evidence: { source: "incident", occurrence: incident.occurrence },
				nextCheckAt: now + config.checkIntervalMs,
				files: null,
				category: "repair",
			},
			now,
		);
		const assignment = ensureAssignment(
			db,
			{
				reservationId: reservation.id,
				projectId,
				planId: INCIDENT_PLAN,
				phaseId: incident.id,
				kind: "diagnose",
				workspaceId: null,
				files: null,
				tests: [],
			},
			now,
		);
		setAssignmentOf(db, reservation.id, assignment.id);
		setDiagnosis(db, incident.id, assignment.id, null, now);
		diagnoses.push({ incidentId: incident.id, assignmentId: assignment.id });
	}
	for (const incident of readIncidents(db, projectId)) {
		if (incident.state !== "open" || active.has(incident.id)) continue;
		resolveIncident(db, incident.id, now);
		releaseReservationByKey(
			db,
			phaseKeyOf(projectId, INCIDENT_PLAN, incident.id),
			"incident-resolved",
			now,
		);
		changed = true;
	}

	closeProblemsNotSeen(db, projectId, "check-stuck", stuckSeen, now);
	closeProblemsNotSeen(db, projectId, "check-failed", failedSeen, now);
	closeProblemsNotSeen(db, projectId, "repair-decision", decisionSeen, now);
	return { changed, diagnoses };
}

async function registerDiagnoses(
	db: PlannerDatabase,
	executor: Executor,
	diagnoses: { incidentId: string; assignmentId: string }[],
	inLease: InLease,
	now: number,
	config: PlannerConfig,
): Promise<void> {
	for (const { assignmentId } of diagnoses) {
		const assignment = getAssignment(db, assignmentId);
		if (!assignment) continue;
		try {
			const result = await executor.register(assignment);
			if (!result.accepted) continue;
			inLease(() => {
				markRegistered(db, assignment.id, now, result.recipient);
				markActive(
					db,
					assignment.reservationId,
					now,
					now + config.checkIntervalMs,
					result.recipient,
				);
			});
		} catch {
			// The assignment stays unregistered; the next round registers it again with the same id.
		}
	}
}
