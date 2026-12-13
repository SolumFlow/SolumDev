import {
	type PlanningSnapshotInput,
	planningSnapshotSchema,
	SNAPSHOT_VERSION,
	type SnapshotPlan,
	type SnapshotPullRequest,
	type SnapshotSession,
	type SourceState,
} from "./planning-snapshot-schema";
import { redactSecrets } from "./redact-secrets";

export const FUTURE_TOLERANCE_MS = 2 * 60_000;
export const DEFAULT_SNAPSHOT_MAX_AGE_MS = 10 * 60_000;

export const SNAPSHOT_PROBLEMS = [
	"unsupported-version",
	"invalid-schema",
	"source-unknown",
	"source-failed",
	"stale",
	"measured-in-future",
] as const;
/** Why a project reader returned nothing to parse. Each blocks only its own project. */
export const READER_PROBLEMS = [
	"untrusted-version",
	"producer-missing",
	"producer-failed",
	"timeout",
	"output-too-large",
	"not-json",
] as const;
export type SnapshotProblemCode =
	| (typeof SNAPSHOT_PROBLEMS)[number]
	| (typeof READER_PROBLEMS)[number];

/** What a problem stops. Monitoring stops only when nothing of the project can be read. */
export type BlockedAction = "start" | "resume" | "reserve" | "monitor";

export interface SnapshotProblem {
	code: SnapshotProblemCode;
	source: string | null;
	blocks: BlockedAction[];
	measuredAt: number | null;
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
	const parsed = planningSnapshotSchema.safeParse(raw);
	if (!parsed.success) {
		return {
			ok: false,
			problem: {
				code: "invalid-schema",
				source: null,
				blocks: EVERYTHING,
				measuredAt: null,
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
			const status = typeof value === "string" ? value : value.status;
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
			} else if (readAt - at > maxAgeMs) {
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
	return {
		ok: true,
		snapshot: {
			projectId: input.projectId,
			snapshotId: input.snapshotId,
			measuredAt,
			readAt,
			baseSha: input.baseSha,
			sources,
			plans: input.plans,
			sessions: input.sessions ?? [],
			pullRequests: (input.pullRequests ?? []).map((pr) => ({
				...pr,
				errorSignature:
					pr.errorSignature == null
						? pr.errorSignature
						: redactSecrets(pr.errorSignature),
			})),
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
