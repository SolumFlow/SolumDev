import type {
	PlanningSnapshot,
	SnapshotProblem,
} from "../contract/parse-planning-snapshot";
import type {
	Provenance,
	SnapshotPhase,
	SnapshotPlan,
	WorkCategory,
} from "../contract/planning-snapshot-schema";
import type { CapacityVerdict } from "./capacity-from-weekly-usage";
import {
	type Decision,
	type NextAction,
	type PhaseGroup,
	type Reason,
	reason,
} from "./decision-reasons";
import {
	countLivePerPlan,
	countsAsOwn,
	type LiveSession,
	phaseKeyOf,
	planKeyOf,
} from "./live-sessions";
import { ProjectOccupancy } from "./phase-occupancy";

export interface ProjectInput {
	projectId: string;
	snapshot: PlanningSnapshot | null;
	/** Why nothing could be read; the phases known from earlier rounds then wait. */
	problem: SnapshotProblem | null;
	knownPhases?: { planId: string; phaseId: string }[];
}

export interface ReservationView {
	projectId: string;
	planId: string;
	phaseId: string;
	owner: Provenance;
	state: "active" | "uncertain";
	files: string[] | null;
	category: WorkCategory | null;
	uncertainSince: number | null;
}

export interface MachineVerdict {
	busy: boolean;
	measuredAt: number | null;
	freeMemoryPercent: number | null;
	load15: number | null;
}

export interface PlannerControls {
	emergencyStop: boolean;
	newStartsPaused: boolean;
	/** Plan keys `projectId/planId`. */
	pausedPlans: ReadonlySet<string>;
	/** Phase keys with priority; a higher number goes first. */
	priority: ReadonlyMap<string, number>;
}

export interface PlannerLimits {
	maxOwnTotal: number;
	maxLivePerPlan: number;
	uncertainTimeoutMs: number;
	checkIntervalMs: number;
}

export interface DecideInput {
	now: number;
	projects: ProjectInput[];
	reservations: ReservationView[];
	sessions: LiveSession[];
	capacity: CapacityVerdict;
	machine: MachineVerdict;
	limits: PlannerLimits;
	controls: PlannerControls;
	/**
	 * Watching only: a phase whose files are unknown is still offered, marked as unchecked. A
	 * planner that starts work keeps it waiting, because nobody can see what it would collide with.
	 */
	unknownFilesWait?: boolean;
}

/** Where the plan and the phase of a decision live, so a screen can find them in its own lists. */
export interface DecisionSubject {
	planTitle: string | null;
	planPath: string | null;
	/** As the project counts it; else the phase's place in its plan, from 1. */
	phaseNumber: number;
	phasePath: string | null;
	pullRequest: number | null;
	workspace: string | null;
}

export interface PhaseDecision {
	key: string;
	projectId: string;
	planId: string;
	phaseId: string;
	decision: Decision;
	reason: Reason;
	/** What the phase would get without the pause or the emergency stop. */
	wouldBe: Decision | null;
	source: string;
	measuredAt: number | null;
	owner: Provenance | null;
	nextAction: NextAction;
	nextCheckAt: number;
	group: PhaseGroup;
	order: number | null;
	files: string[] | null;
	category: WorkCategory;
	/** Absent on a decision that an older build stored. */
	about?: DecisionSubject;
	/** Offered although its files, or the files of other work in the project, are unknown. */
	filesUnchecked?: boolean;
}

export interface SlotSummary {
	most: number;
	used: number;
	free: number;
	proposed: number;
	/** One place kept for finishing a plan while repairs wait. */
	finishPlaceHeld: boolean;
}

export interface DecideOutput {
	decisions: PhaseDecision[];
	/** Start and resume proposals in the planner's order; a reservation decides each again. */
	proposals: string[];
	slots: SlotSummary;
}

const DONE_STATUSES = new Set([
	"done",
	"canceled",
	"cancelled",
	"duplicate",
	"gebouwd",
]);
const UNAPPROVED_STATUSES = new Set(["backlog", "triage", "actie tim", "idea"]);
const IN_REVIEW = new Set(["in review"]);
const IN_PROGRESS = new Set(["in progress", "fixing"]);

const norm = (status: string | null) => (status ?? "").trim().toLowerCase();
const isDone = (status: string | null) => DONE_STATUSES.has(norm(status));

const FILE_FINISHED = /^(completed|done|gebouwd)(\s+\d{4}-\d{2}-\d{2})?\s*$/i;
const FILE_DROPPED = /^(canceled|cancelled|vervallen)(\s|$)/i;

/**
 * Done by its status, or, when the project knows no status of the phase, by what the
 * phase's own file says. Null: neither says it, so nobody knows.
 */
export function phaseIsDone(
	plan: Pick<SnapshotPlan, "status">,
	phase: Pick<SnapshotPhase, "status" | "fileStatus">,
): boolean | null {
	if (isDone(plan.status) || isDone(phase.status)) return true;
	if (phase.status !== null) return false;
	const file = phase.fileStatus ?? "";
	return FILE_FINISHED.test(file) || FILE_DROPPED.test(file) ? true : null;
}

function planApproved(plan: SnapshotPlan): boolean {
	if (plan.approved != null) return plan.approved;
	return !UNAPPROVED_STATUSES.has(norm(plan.status));
}

interface Candidate {
	base: Omit<PhaseDecision, "decision" | "reason" | "nextAction" | "group">;
	kind: "start" | "resume";
	index: number;
	priority: number;
}

export function decidePhases(input: DecideInput): DecideOutput {
	const { now, limits, capacity, machine, controls } = input;
	const nextCheckAt = now + limits.checkIntervalMs;
	const decisions: PhaseDecision[] = [];
	const occupancy = new ProjectOccupancy();
	const liveByKey = new Map<string, LiveSession>();
	for (const session of input.sessions) {
		if (session.phaseId) {
			liveByKey.set(
				phaseKeyOf(session.projectId, session.planId, session.phaseId),
				session,
			);
		}
	}
	const reservationByKey = new Map(
		input.reservations.map((item) => [
			phaseKeyOf(item.projectId, item.planId, item.phaseId),
			item,
		]),
	);
	const planLoad = countLivePerPlan(input.sessions);
	const planPhases = new Map<string, Set<string>>();
	const addPlanLoad = (projectId: string, planId: string, phaseId: string) => {
		const plan = planKeyOf(projectId, planId);
		const set = planPhases.get(plan) ?? new Set<string>();
		if (!set.has(phaseId)) {
			set.add(phaseId);
			planPhases.set(plan, set);
		}
	};
	for (const item of input.reservations) {
		if (!liveByKey.has(phaseKeyOf(item.projectId, item.planId, item.phaseId))) {
			addPlanLoad(item.projectId, item.planId, item.phaseId);
		}
	}
	const loadOf = (projectId: string, planId: string) =>
		(planLoad.get(planKeyOf(projectId, planId)) ?? 0) +
		(planPhases.get(planKeyOf(projectId, planId))?.size ?? 0);

	const ownKeys = new Set<string>();
	let finishRunning = false;
	for (const item of input.reservations) {
		if (countsAsOwn(item.owner)) {
			ownKeys.add(phaseKeyOf(item.projectId, item.planId, item.phaseId));
			if ((item.category ?? "finish") === "finish") finishRunning = true;
		}
	}
	input.sessions.forEach((session, index) => {
		if (countsAsOwn(session.owner)) {
			ownKeys.add(
				session.phaseId
					? phaseKeyOf(session.projectId, session.planId, session.phaseId)
					: `${session.projectId}/${session.planId}/#${index}`,
			);
		}
	});
	const most = Math.max(0, Math.min(capacity.most, limits.maxOwnTotal));
	let free = Math.max(0, most - ownKeys.size);

	const candidates: Candidate[] = [];
	const pushDecision = (
		base: Candidate["base"],
		decision: Decision,
		why: Reason,
		nextAction: NextAction,
		group: PhaseGroup,
	) => decisions.push({ ...base, decision, reason: why, nextAction, group });

	for (const project of input.projects) {
		const { projectId, snapshot } = project;
		if (!snapshot) {
			for (const known of project.knownPhases ?? []) {
				pushDecision(
					{
						key: phaseKeyOf(projectId, known.planId, known.phaseId),
						projectId,
						planId: known.planId,
						phaseId: known.phaseId,
						wouldBe: null,
						source: `${projectId}:reader`,
						measuredAt: project.problem?.measuredAt ?? null,
						owner:
							reservationByKey.get(
								phaseKeyOf(projectId, known.planId, known.phaseId),
							)?.owner ?? null,
						nextCheckAt,
						order: null,
						files: null,
						category: "finish",
					},
					"wait",
					reason("source-missing", {
						source: "snapshot",
						problem: project.problem?.code ?? null,
					}),
					"wait-for-source",
					"queue",
				);
			}
			continue;
		}
		const source = `${projectId}:snapshot:${snapshot.snapshotId}`;
		const stateOf = new Map<string, PhaseState>();
		for (const plan of snapshot.plans) {
			for (const phase of plan.phases) {
				stateOf.set(`${plan.id}/${phase.id}`, {
					done: phaseIsDone(plan, phase),
					status: phase.status,
				});
			}
		}
		for (const pr of snapshot.pullRequests) {
			if (pr.state !== "passed" && pr.state !== "cancelled" && pr.files) {
				occupancy.add(projectId, {
					key: `pr#${pr.number}`,
					planId: pr.planId ?? null,
					phaseId: pr.phaseId ?? null,
					pr: pr.number,
					files: pr.files,
				});
			}
		}
		let index = 0;
		for (const plan of snapshot.plans) {
			for (const [place, phase] of plan.phases.entries()) {
				index += 1;
				const key = phaseKeyOf(projectId, plan.id, phase.id);
				const reservation = reservationByKey.get(key);
				const live = liveByKey.get(key);
				const base: Candidate["base"] = {
					key,
					projectId,
					planId: plan.id,
					phaseId: phase.id,
					wouldBe: null,
					source,
					measuredAt: snapshot.measuredAt,
					owner: reservation?.owner ?? live?.owner ?? phase.provenance ?? null,
					nextCheckAt,
					order: null,
					files: phase.files ?? null,
					category: phase.category ?? "finish",
					about: {
						planTitle: plan.title ?? null,
						planPath: plan.path ?? null,
						phaseNumber: phase.number ?? place + 1,
						phasePath: phase.path ?? null,
						pullRequest: phase.pr,
						workspace: phase.workspace ?? null,
					},
				};
				const occupant = () =>
					occupancy.add(projectId, {
						key,
						planId: plan.id,
						phaseId: phase.id,
						pr: phase.pr,
						files: reservation?.files ?? phase.files ?? null,
					});
				if (phaseIsDone(plan, phase)) {
					pushDecision(base, "done", reason("done"), "none", "done");
					continue;
				}
				if (reservation?.state === "uncertain") {
					occupant();
					addPlanLoad(projectId, plan.id, phase.id);
					const since = reservation.uncertainSince ?? now;
					const expired = now - since >= limits.uncertainTimeoutMs;
					pushDecision(
						{
							...base,
							source: "planner:reservation",
							measuredAt: since,
							nextCheckAt: expired
								? nextCheckAt
								: Math.min(nextCheckAt, since + limits.uncertainTimeoutMs),
						},
						expired ? "needs-review" : "wait",
						reason("owner-unknown", { since }),
						expired ? "decide" : "wait-for-owner",
						"unattended",
					);
					continue;
				}
				if (reservation || live) {
					occupant();
					pushDecision(
						base,
						"wait",
						reason("running", {
							owner: reservation?.owner ?? live?.owner ?? null,
						}),
						"none",
						"running",
					);
					continue;
				}
				if (phase.work === "session") {
					occupant();
					addPlanLoad(projectId, plan.id, phase.id);
					pushDecision(
						base,
						"wait",
						reason("running", { owner: null }),
						"none",
						"running",
					);
					continue;
				}
				const status = norm(phase.status);
				if (IN_REVIEW.has(status) || phase.work === "review") {
					occupant();
					pushDecision(
						base,
						"wait",
						reason("in-review", { pr: phase.pr }),
						"wait-for-review",
						"running",
					);
					continue;
				}
				if (phase.pr !== null || phase.work === "parked") {
					occupant();
					pushDecision(
						base,
						"wait",
						reason("pr-open", { pr: phase.pr }),
						"wait-for-pull-request",
						"running",
					);
					continue;
				}
				const unlinked =
					IN_PROGRESS.has(status) ||
					phase.work === "build" ||
					phase.work === "repair" ||
					phase.work === "branch";
				if (unlinked) occupant();
				const blocked = staticBlock({
					plan,
					phase,
					projectId,
					snapshot,
					stateOf,
					controls,
					kind: unlinked ? "resume" : "start",
				});
				if (blocked) {
					pushDecision(
						{ ...base, wouldBe: blocked.wouldBe ?? null },
						blocked.decision,
						blocked.reason,
						blocked.nextAction,
						unlinked ? "unattended" : "queue",
					);
					continue;
				}
				candidates.push({
					base,
					kind: unlinked ? "resume" : "start",
					index,
					priority: controls.priority.get(key) ?? 0,
				});
			}
		}
	}

	const categoryRank: Record<WorkCategory, number> = {
		repair: 0,
		finish: 1,
		small: 2,
		normal: 3,
	};
	candidates.sort(
		(a, b) =>
			(a.kind === "resume" ? 0 : 1) - (b.kind === "resume" ? 0 : 1) ||
			b.priority - a.priority ||
			categoryRank[a.base.category] - categoryRank[b.base.category] ||
			a.index - b.index,
	);

	const proposals: string[] = [];
	let order = 0;
	let finishPlaceHeld = false;
	for (const candidate of candidates) {
		const { base } = candidate;
		order += 1;
		let queued: typeof base & { order: number } = { ...base, order };
		const group: PhaseGroup =
			candidate.kind === "resume" ? "unattended" : "queue";
		if (candidate.kind === "start") {
			let conflict = occupancy.conflict(base.projectId, base.key, base.files);
			if (
				conflict?.code === "files-unknown" &&
				input.unknownFilesWait === false
			) {
				conflict = occupancy.conflict(base.projectId, base.key, base.files, {
					unknownOverlaps: false,
				});
				if (!conflict) queued = { ...queued, filesUnchecked: true };
			}
			if (conflict) {
				pushDecision(
					queued,
					conflict.code === "files-unknown" ? "needs-review" : "wait",
					conflict,
					conflict.code === "files-unknown" ? "decide" : "wait-for-phase",
					group,
				);
				continue;
			}
		}
		if (loadOf(base.projectId, base.planId) >= limits.maxLivePerPlan) {
			pushDecision(
				queued,
				"wait",
				reason("plan-limit-two-live", { most: limits.maxLivePerPlan }),
				"wait-for-phase",
				group,
			);
			continue;
		}
		const allowed = categoryAllowed(capacity, base.category);
		if (allowed) {
			pushDecision(
				{
					...queued,
					source: "weekly-usage",
					measuredAt: capacity.measuredAt,
				},
				"wait",
				allowed,
				"wait-for-capacity",
				group,
			);
			continue;
		}
		if (machine.busy) {
			pushDecision(
				{ ...queued, source: "machine", measuredAt: machine.measuredAt },
				"wait",
				reason("machine-busy", {
					freeMemoryPercent: machine.freeMemoryPercent,
					load15: machine.load15,
				}),
				"wait-for-machine",
				group,
			);
			continue;
		}
		const holdForFinish =
			base.category === "repair" && most >= 2 && !finishRunning && free <= 1;
		if (free <= 0 || holdForFinish) {
			if (holdForFinish) finishPlaceHeld = true;
			pushDecision(
				{ ...queued, source: "weekly-usage", measuredAt: capacity.measuredAt },
				"wait",
				reason("capacity-full", {
					most,
					used: ownKeys.size,
					percent: capacity.percent,
					heldForFinish: holdForFinish,
				}),
				"wait-for-capacity",
				group,
			);
			continue;
		}
		const decision: Decision = candidate.kind;
		free -= 1;
		if (base.category === "finish") finishRunning = true;
		occupancy.add(base.projectId, {
			key: base.key,
			planId: base.planId,
			phaseId: base.phaseId,
			pr: null,
			files: base.files,
		});
		addPlanLoad(base.projectId, base.planId, base.phaseId);
		const stop = controls.emergencyStop
			? reason("emergency-stop")
			: controls.newStartsPaused
				? reason("new-starts-paused")
				: null;
		if (stop) {
			pushDecision(
				{ ...queued, wouldBe: decision },
				"wait",
				stop,
				controls.emergencyStop ? "release-emergency-stop" : "resume-new-starts",
				group,
			);
			continue;
		}
		proposals.push(base.key);
		pushDecision(
			{ ...queued, owner: "auto" },
			decision,
			decision === "resume"
				? reason("existing-work-unlinked")
				: reason("ready", { category: base.category }),
			decision === "resume" ? "link-existing-work" : "register-assignment",
			group,
		);
	}

	return {
		decisions,
		proposals,
		slots: {
			most,
			used: Math.min(most, ownKeys.size),
			free: Math.max(0, most - ownKeys.size),
			proposed: proposals.length,
			finishPlaceHeld,
		},
	};
}

function categoryAllowed(
	capacity: CapacityVerdict,
	category: WorkCategory,
): Reason | null {
	const params = { percent: capacity.percent, most: capacity.most };
	switch (capacity.allowed) {
		case "normal":
			return null;
		case "repair-and-small":
			return category === "normal"
				? reason("capacity-small-work-only", params)
				: null;
		case "repair-only":
			return category === "repair"
				? null
				: reason("capacity-repair-only", params);
		case "none":
			return reason("capacity-full", {
				...params,
				used: 0,
				heldForFinish: false,
			});
	}
}

interface PhaseState {
	done: boolean | null;
	status: string | null;
}

interface StaticBlock {
	decision: Decision;
	reason: Reason;
	nextAction: NextAction;
	wouldBe?: Decision;
}

function staticBlock(args: {
	plan: SnapshotPlan;
	phase: SnapshotPhase;
	projectId: string;
	snapshot: PlanningSnapshot;
	stateOf: Map<string, PhaseState>;
	controls: PlannerControls;
	kind: "start" | "resume";
}): StaticBlock | null {
	const { plan, phase, projectId, snapshot, stateOf, controls, kind } = args;
	const unknown =
		phase.status === null
			? "phase"
			: plan.status === null && plan.approved == null
				? "plan"
				: null;
	if (unknown) {
		return {
			decision: "needs-review",
			reason: reason("status-unknown", {
				of: unknown,
				fileStatus: phase.fileStatus ?? null,
			}),
			nextAction: "decide",
		};
	}
	if (!planApproved(plan) || phase.approved === false) {
		return {
			decision: "wait",
			reason: reason("plan-not-approved", { status: plan.status }),
			nextAction: "wait-for-approval",
		};
	}
	if (controls.pausedPlans.has(planKeyOf(projectId, plan.id))) {
		return {
			decision: "wait",
			reason: reason("plan-paused"),
			nextAction: "resume-plan",
			wouldBe: kind,
		};
	}
	if (kind === "start") {
		if (phase.dependsOn === null) {
			return {
				decision: "needs-review",
				reason: reason("depends-unknown", { phase: null }),
				nextAction: "decide",
			};
		}
		for (const dep of phase.dependsOn) {
			const depKey = dep.includes("/") ? dep : `${plan.id}/${dep}`;
			const state = stateOf.get(depKey);
			if (state === undefined || state.done === null) {
				return {
					decision: "needs-review",
					reason: reason("depends-unknown", { phase: dep }),
					nextAction: "decide",
				};
			}
			if (!state.done) {
				return {
					decision: "wait",
					reason: reason("depends-on-open-phase", {
						phase: dep,
						status: state.status,
					}),
					nextAction: "wait-for-phase",
				};
			}
		}
	}
	const problem = snapshot.problems.find((item) => item.blocks.includes(kind));
	if (problem) {
		const stale =
			problem.code === "stale" || problem.code === "measured-in-future";
		return {
			decision: "wait",
			reason: stale
				? reason("stale-measurement", {
						source: problem.source,
						measuredAt: problem.measuredAt,
						problem: problem.code,
					})
				: reason("source-missing", {
						source: problem.source,
						problem: problem.code,
					}),
			nextAction: "wait-for-source",
		};
	}
	return null;
}
