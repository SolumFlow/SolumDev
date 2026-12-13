import type { Assignment, Recipient } from "../store/assignments";

export type ExecutorStatus =
	| "registered"
	| "running"
	| "parked"
	| "stopped"
	| "unknown";

export interface RegisterResult {
	accepted: boolean;
	recipient: Recipient | null;
}

/** Whatever carries out an assignment. In this build only the local test executor exists. */
export interface Executor {
	readonly kind: "local-test";
	register(assignment: Assignment): Promise<RegisterResult>;
	status(assignmentId: string): Promise<ExecutorStatus>;
	stop(assignmentId: string): Promise<ExecutorStatus>;
}
