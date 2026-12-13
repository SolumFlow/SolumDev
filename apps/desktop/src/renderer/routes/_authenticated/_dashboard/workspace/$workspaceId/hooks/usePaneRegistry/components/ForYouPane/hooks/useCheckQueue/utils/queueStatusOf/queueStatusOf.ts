import type { CheckQueueAbsence, CheckQueueView } from "../../types";

export const OLD_HOST: CheckQueueAbsence = { state: "old-host" };

export function isOldHost(error: unknown): boolean {
	return /No procedure found/.test(String(error));
}

/** A host from before the check queue answers that it has no such procedure. */
export async function statusOrOldHost<Status>(
	read: () => Promise<Status>,
): Promise<Status | CheckQueueAbsence> {
	try {
		return await read();
	} catch (error) {
		if (isOldHost(error)) return OLD_HOST;
		throw error;
	}
}

interface QueueStatusInput {
	hasHost: boolean;
	/** The last answer of the host; it stays when a later read fails. */
	answer: CheckQueueView | undefined;
	/** Why the read failed, or null when it did not. */
	failure: string | null;
}

/** What the Checks tab says about the queue: the host's answer, or why there is none. */
export function queueStatusOf({
	hasHost,
	answer,
	failure,
}: QueueStatusInput): CheckQueueView | undefined {
	if (!hasHost) return { state: "unreadable", message: null };
	if (answer) return answer;
	if (failure !== null) return { state: "unreadable", message: failure };
	return undefined;
}
