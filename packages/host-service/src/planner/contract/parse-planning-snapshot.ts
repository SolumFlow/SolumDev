import type { z } from "zod";
import {
	listedPullRequestSchema,
	type PlanningSnapshotInput,
	planningSnapshotEnvelopeSchema,
	planSchema,
	pullRequestSchema,
	SNAPSHOT_VERSION,
	type SnapshotPlan,
	type SnapshotPullRequest,
	type SnapshotSession,
	type SourceState,
} from "./planning-snapshot-schema";
import { redactSecrets } from "./redact-secrets";

export const FUTURE_TOLERANCE_MS = 2 * 60_000;
export const DEFAULT_SNAPSHOT_MAX_AGE_MS = 10 * 60_000;

import type { SnapshotProblemCode } from "../decide/decision-reasons";

export {
	READER_PROBLEMS,
	SNAPSHOT_PROBLEMS,
	type SnapshotProblemCode,
} from "../decide/decision-reasons";

/** What a problem stops. Monitoring stops only when nothing of the project can be read. */
export type BlockedAction = "start" | "resume" | "reserve" | "monitor";

export interface SnapshotProblem {
	code: SnapshotProblemCode;
	source: string | null;
	blocks: BlockedAction[];
	measuredAt: number | null;
	/** Where the input did not fit, in the reader's words. It is data, never an instruction. */
	detail?: string | null;
	/** How many items the problem is about, when it is about more than one. */
	count?: number | null;
}

export interface SnapshotSource {
	name: string;
	status: SourceState;
	measuredAt: number;
}

export interface PlanningSnapshot {
	projectId: string;
	snapshotId: string;
	measuredAt: number;
	readAt: number;
	baseSha: string | null;
	sources: SnapshotSource[];
	plans: SnapshotPlan[];
	sessions: SnapshotSession[];
	pullRequests: SnapshotPullRequest[];
	legacy: PlanningSnapshotInput["legacy"];
	problems: SnapshotProblem[];
}

export type ParseSnapshotResult =
	| { ok: true; snapshot: PlanningSnapshot }
	| { ok: false; problem: SnapshotProblem };

const STARTS: BlockedAction[] = ["start", "resume", "reserve"];
const EVERYTHING: BlockedAction[] = [...STARTS, "monitor"];

export interface ParseSnapshotOptions {
	readAt: number;
	maxAgeMs?: number;
}

const firstIssue = (error: z.ZodError): string => {
	const issue = error.issues[0];
	if (!issue) return "";
	return `${issue.path.join(".")}: ${issue.message}`.slice(0, 200);
};

const idOf = (raw: unknown): string | null => {
	const id =
		raw && typeof raw === "object" ? (raw as { id?: unknown }).id : null;
	return typeof id === "string" && id.trim() ? id.trim().slice(0, 200) : null;
};

/**
 * A phase without an id of its own is named by its path. A key holds no slash, so the
 * slashes of such an id become colons, in the id and in the dependencies that name it.
 */
function withSlashFreePhaseIds(raw: unknown): unknown {
	const phases =
		raw && typeof raw === "object"
			? (raw as { phases?: unknown }).phases
			: null;
	if (!Array.isArray(phases)) return raw;
	const renamed = new Map<string, string>();
	for (const phase of phases) {
		const id = idOf(phase);
		if (id?.includes("/")) renamed.set(id, id.replaceAll("/", ":"));
	}
	if (renamed.size === 0) return raw;
	const rename = (value: unknown) =>
		typeof value === "string" ? (renamed.get(value.trim()) ?? value) : value;
	return {
		...(raw as object),
		phases: phases.map((phase) => {
			if (!phase || typeof phase !== "object") return phase;
			const { id, dependsOn } = phase as { id?: unknown; dependsOn?: unknown };
			return {
				...phase,
				id: rename(id),
				dependsOn: Array.isArray(dependsOn) ? dependsOn.map(rename) : dependsOn,
			};
		}),
	};
}

export function parsePlanningSnapshot(
	raw: unknown,
	options: ParseSnapshotOptions,
): ParseSnapshotResult {
	const { readAt } = options;
	const maxAgeMs = options.maxAgeMs ?? DEFAULT_SNAPSHOT_MAX_AGE_MS;
	const version =
		raw && typeof raw === "object" && "version" in raw
			? (raw as { version: unknown }).version
			: undefined;
	if (version !== SNAPSHOT_VERSION) {
		return {
			ok: false,
			problem: {
				code: "unsupported-version",
				source: null,
				blocks: EVERYTHING,
				measuredAt: null,
			},
		};
	}
	const parsed = planningSnapshotEnvelopeSchema.safeParse(raw);
	if (!parsed.success) {
		return {
			ok: false,
			problem: {
				code: "invalid-schema",
				source: null,
				blocks: EVERYTHING,
				measuredAt: null,
				detail: firstIssue(parsed.error),
			},
		};
	}
	const input = parsed.data;
	const claimed = Date.parse(input.measuredAt);
	if (claimed - readAt > FUTURE_TOLERANCE_MS) {
		return {
			ok: false,
			problem: {
				code: "measured-in-future",
				source: null,
				blocks: EVERYTHING,
				measuredAt: claimed,
			},
		};
	}
	const measuredAt = Math.min(claimed, readAt);
	const problems: SnapshotProblem[] = [];
	const sources: SnapshotSource[] = Object.entries(input.sources).map(
		([name, value]) => {
			const reported = typeof value === "string" ? value : value.status;
			const status: SourceState =
				reported === "error"
					? "failed"
					: reported === "missing"
						? "unknown"
						: reported;
			const at =
				typeof value === "string" || value.measuredAt === null
					? measuredAt
					: Date.parse(value.measuredAt);
			if (at - readAt > FUTURE_TOLERANCE_MS) {
				problems.push({
					code: "measured-in-future",
					source: name,
					blocks: STARTS,
					measuredAt: at,
				});
			} else if (status === "failed" || status === "unknown") {
				problems.push({
					code: status === "failed" ? "source-failed" : "source-unknown",
					source: name,
					blocks: STARTS,
					measuredAt: Math.min(at, readAt),
				});
			} else if (status === "stale" || readAt - at > maxAgeMs) {
				problems.push({
					code: "stale",
					source: name,
					blocks: STARTS,
					measuredAt: at,
				});
			}
			return { name, status, measuredAt: Math.min(at, readAt) };
		},
	);
	if (readAt - measuredAt > maxAgeMs) {
		problems.push({ code: "stale", source: null, blocks: STARTS, measuredAt });
	}
	const plans: SnapshotPlan[] = [];
	input.plans.forEach((item, index) => {
		const plan = planSchema.safeParse(withSlashFreePhaseIds(item));
		if (plan.success) {
			plans.push(plan.data);
			return;
		}
		problems.push({
			code: "plan-unreadable",
			source: idOf(item) ?? `#${index + 1}`,
			blocks: STARTS,
			measuredAt,
			detail: firstIssue(plan.error),
		});
	});
	const pullRequests: SnapshotPullRequest[] = [];
	let unwatched = 0;
	let unreadable = 0;
	let unreadableDetail: string | null = null;
	for (const item of input.pullRequests ?? []) {
		const checked = pullRequestSchema.safeParse(item);
		if (checked.success) {
			const pr = checked.data;
			pullRequests.push({
				...pr,
				errorSignature:
					pr.errorSignature == null
						? pr.errorSignature
						: redactSecrets(pr.errorSignature),
			});
		} else if (listedPullRequestSchema.safeParse(item).success) {
			unwatched += 1;
		} else {
			unreadable += 1;
			unreadableDetail ??= firstIssue(checked.error);
		}
	}
	if (unwatched > 0) {
		problems.push({
			code: "pull-requests-unwatched",
			source: "pullRequests",
			blocks: [],
			measuredAt,
			count: unwatched,
		});
	}
	if (unreadable > 0) {
		problems.push({
			code: "pull-request-unreadable",
			source: "pullRequests",
			blocks: STARTS,
			measuredAt,
			detail: unreadableDetail,
			count: unreadable,
		});
	}
	return {
		ok: true,
		snapshot: {
			projectId: input.projectId,
			snapshotId: input.snapshotId,
			measuredAt,
			readAt,
			baseSha: input.baseSha,
			sources,
			plans,
			sessions: input.sessions ?? [],
			pullRequests,
			legacy: input.legacy,
			problems,
		},
	};
}

/** True when a problem of the snapshot stops this action. */
export function snapshotBlocks(
	snapshot: Pick<PlanningSnapshot, "problems">,
	action: BlockedAction,
): SnapshotProblem | undefined {
	return snapshot.problems.find((problem) => problem.blocks.includes(action));
}
