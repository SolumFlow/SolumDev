import type {
	RepositoryBinding,
	RepositoryBindings,
} from "./repository-bindings";
import type { TicketWork } from "./technical-order-schema";

export type ManualReason =
	| "not-released"
	| "bindings-not-usable"
	| "no-repository"
	| "not-handed-over"
	| "no-allowed-paths";

export type Acceptance =
	| { kind: "run"; binding: RepositoryBinding; allowedPaths: string[] }
	/** Someone does this work outside this route: show it and start nothing. */
	| { kind: "elsewhere"; reference: string }
	| { kind: "nothing-released" }
	| { kind: "manual"; reason: ManualReason };

const segments = (path: string) =>
	path.split("/").filter((part) => part !== "" && part !== ".");

function isInside(path: string, folder: string): boolean {
	const parts = segments(path);
	return segments(folder).every((part, index) => parts[index] === part);
}

/** Only what both the order and the repository binding allow. */
export function sharedPaths(
	ordered: readonly string[],
	bound: readonly string[],
): string[] {
	const shared = ordered.flatMap((path) =>
		bound.flatMap((folder) =>
			isInside(path, folder) ? [path] : isInside(folder, path) ? [folder] : [],
		),
	);
	return [...new Set(shared)];
}

export function acceptTechnicalOrder(
	{ order, technicalReference }: TicketWork,
	repositories: RepositoryBindings,
): Acceptance {
	if (!order) {
		return technicalReference
			? { kind: "elsewhere", reference: technicalReference }
			: { kind: "nothing-released" };
	}
	const manual = (reason: ManualReason): Acceptance => ({
		kind: "manual",
		reason,
	});
	if (!order.releasedBy || !order.releasedAt) return manual("not-released");
	if (repositories.kind !== "ok") return manual("bindings-not-usable");
	const binding = repositories.bindings.find(
		(one) =>
			one.accountId === order.accountId &&
			one.projectId === order.projectId &&
			one.repositoryId === order.repositoryId,
	);
	if (!binding) return manual("no-repository");
	if (!binding.handedOver) return manual("not-handed-over");
	const allowedPaths = sharedPaths(order.allowedPaths, binding.allowedPaths);
	if (allowedPaths.length === 0) return manual("no-allowed-paths");
	return { kind: "run", binding, allowedPaths };
}
