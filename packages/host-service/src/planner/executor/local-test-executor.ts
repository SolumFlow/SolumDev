import type { Assignment, Recipient } from "../store/assignments";
import { immediate, type PlannerDatabase } from "../store/planner-database";
import type { Executor, ExecutorStatus, RegisterResult } from "./executor";

/**
 * Only writes down what it was given, in the database of its own mode. It never runs a
 * command, starts an agent or reads one from project data.
 */
export class LocalTestExecutor implements Executor {
	readonly kind = "local-test" as const;
	private unreachable = false;

	constructor(
		private readonly db: PlannerDatabase,
		private readonly now: () => number,
	) {}

	/** For scenarios: an executor that cannot be reached leaves a reservation uncertain. */
	setUnreachable(value: boolean): void {
		this.unreachable = value;
	}

	private guard(): void {
		if (this.unreachable) throw new Error("local test executor unreachable");
	}

	async register(assignment: Assignment): Promise<RegisterResult> {
		this.guard();
		const now = this.now();
		const recipient: Recipient = assignment.recipient ?? {
			workspaceId: assignment.workspaceId ?? `sim-workspace-${assignment.id}`,
			terminalId: `sim-terminal-${assignment.id}`,
			agentId: "claude",
			launchId: `sim-launch-${assignment.id}`,
			agentSessionId: `sim-session-${assignment.id}`,
			startedAt: now,
		};
		immediate(this.db, () => {
			this.db
				.prepare(
					"INSERT INTO executor_registrations (assignment_id, payload, state, registered_at, updated_at) VALUES (?, ?, 'registered', ?, ?) ON CONFLICT (assignment_id) DO NOTHING",
				)
				.run(
					assignment.id,
					JSON.stringify({ assignment, recipient }),
					now,
					now,
				);
		});
		return { accepted: true, recipient };
	}

	async status(assignmentId: string): Promise<ExecutorStatus> {
		this.guard();
		const row = this.db
			.prepare(
				"SELECT state FROM executor_registrations WHERE assignment_id = ?",
			)
			.get(assignmentId);
		return row ? (String(row.state) as ExecutorStatus) : "unknown";
	}

	async stop(assignmentId: string): Promise<ExecutorStatus> {
		return this.setState(assignmentId, "stopped");
	}

	/** For scenarios: the session opened its PR and parked. */
	async park(assignmentId: string): Promise<ExecutorStatus> {
		return this.setState(assignmentId, "parked");
	}

	async forget(assignmentId: string): Promise<void> {
		this.db
			.prepare("DELETE FROM executor_registrations WHERE assignment_id = ?")
			.run(assignmentId);
	}

	registrations(): { assignmentId: string; state: string }[] {
		return this.db
			.prepare(
				"SELECT assignment_id, state FROM executor_registrations ORDER BY registered_at, assignment_id",
			)
			.all()
			.map((row) => ({
				assignmentId: String(row.assignment_id),
				state: String(row.state),
			}));
	}

	private async setState(
		assignmentId: string,
		state: ExecutorStatus,
	): Promise<ExecutorStatus> {
		this.guard();
		const changed = this.db
			.prepare(
				"UPDATE executor_registrations SET state = ?, updated_at = ? WHERE assignment_id = ?",
			)
			.run(state, this.now(), assignmentId).changes;
		return changed === 1 ? state : "unknown";
	}
}
