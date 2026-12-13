import { createHash } from "node:crypto";

export interface FailedCheck {
	number: number;
	headSha: string | null;
	failingStep: string | null;
	errorSignature: string | null;
	sharedInfra: boolean | null;
}

export interface IncidentGroup {
	id: string;
	failingStep: string;
	errorSignature: string;
	numbers: number[];
}

export const incidentIdOf = (
	projectId: string,
	step: string,
	signature: string,
): string =>
	`inc_${createHash("sha256").update(`${projectId}\u0000${step}\u0000${signature}`).digest("hex").slice(0, 20)}`;

/**
 * Failed checks on shared infrastructure with the same blocking step and error signature.
 * One pull request is a failure of its own; from the second one on it is one incident. An
 * incident that is already open keeps counting its pull requests, so a third one joins it.
 */
export function groupIncidents(
	projectId: string,
	failed: FailedCheck[],
	openIncidentIds: ReadonlySet<string>,
): IncidentGroup[] {
	const groups = new Map<string, IncidentGroup>();
	for (const check of failed) {
		if (
			check.sharedInfra !== true ||
			!check.failingStep ||
			!check.errorSignature
		)
			continue;
		const id = incidentIdOf(projectId, check.failingStep, check.errorSignature);
		const group = groups.get(id) ?? {
			id,
			failingStep: check.failingStep,
			errorSignature: check.errorSignature,
			numbers: [],
		};
		group.numbers.push(check.number);
		groups.set(id, group);
	}
	return [...groups.values()]
		.filter(
			(group) => group.numbers.length >= 2 || openIncidentIds.has(group.id),
		)
		.map((group) => ({
			...group,
			numbers: [...group.numbers].sort((a, b) => a - b),
		}));
}
