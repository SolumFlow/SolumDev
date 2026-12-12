/** The voorman starts no session of his own past these; the app warns instead. */
export const VOORMAN_MAX_WORKING_SESSIONS = 5;
export const VOORMAN_MIN_FREE_MEMORY_PERCENT = 15;
export const VOORMAN_MAX_LOAD_PER_CORE = 1.5;

export interface MachineLoad {
	freeMemoryPercent: number;
	loadAverage15m: number;
	cpuCoreCount: number;
}

export interface StartLoad {
	workingSessions: number;
	machine: MachineLoad | null;
	tooManySessions: boolean;
	lowMemory: boolean;
	highLoad: boolean;
	overLimit: boolean;
}

/** How busy this Mac is right before the user starts one more session. */
export function startLoad(
	workingSessions: number,
	machine: MachineLoad | null,
): StartLoad {
	const tooManySessions = workingSessions >= VOORMAN_MAX_WORKING_SESSIONS;
	const lowMemory =
		machine !== null &&
		machine.freeMemoryPercent <= VOORMAN_MIN_FREE_MEMORY_PERCENT;
	const highLoad =
		machine !== null &&
		machine.loadAverage15m >= machine.cpuCoreCount * VOORMAN_MAX_LOAD_PER_CORE;
	return {
		workingSessions,
		machine,
		tooManySessions,
		lowMemory,
		highLoad,
		overLimit: tooManySessions || lowMemory || highLoad,
	};
}
