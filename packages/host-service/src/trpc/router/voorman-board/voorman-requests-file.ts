import { randomUUID } from "node:crypto";
import { readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import {
	DEFAULT_LOCK_TIMING,
	withFileLock,
} from "../session-actions/actions-file";

/** What the app asks the voorman; he answers in his round. One route for every kind. */
export const VOORMAN_REQUESTS_FILE = "paradev/voorman-requests.json";
const MAX_FILE_BYTES = 512 * 1024;
const MAX_CLOSED = 200;

export const REQUEST_KINDS = ["reassess", "repair", "retest", "merge"] as const;

export const requestTargetSchema = z.object({
	plan: z.string().trim().min(1).max(200).nullish(),
	phase: z.number().int().min(0).nullish(),
	pr: z.number().int().min(1).nullish(),
	repo: z.string().trim().min(1).max(200).nullish(),
	/** The PR head the user saw; a merge or retest on another head is refused. */
	head: z.string().trim().min(7).max(64).nullish(),
});

export const requestResultSchema = z.object({
	pr: z.number().int().min(1),
	repo: z.string().trim().min(1).max(200).nullish(),
	status: z.enum(["done", "refused"]),
	answer: z.string().max(500).nullish(),
});

const requestSchema = z.object({
	/** Chosen by the app, so a second click or a second window adds nothing. */
	id: z.string().min(8).max(100),
	kind: z.enum(REQUEST_KINDS),
	target: requestTargetSchema,
	/** More PRs after the target, in the order the user chose; for a merge of several. */
	more: z.array(requestTargetSchema).max(20).nullish(),
	/** What became of each PR of a request for several. */
	results: z.array(requestResultSchema).max(21).nullish(),
	requestedAt: z.number(),
	status: z.enum(["open", "taken", "done", "refused"]),
	answer: z.string().max(500).nullish(),
	answeredAt: z.number().nullish(),
});

const fileSchema = z.object({
	version: z.literal(1),
	requests: z.array(requestSchema),
});

export type VoormanRequest = z.infer<typeof requestSchema>;
export type VoormanRequestKind = (typeof REQUEST_KINDS)[number];

export function voormanRequestsPath(commonGitDir: string): string {
	return join(commonGitDir, VOORMAN_REQUESTS_FILE);
}

async function readFileRequests(
	path: string,
): Promise<VoormanRequest[] | null> {
	const info = await stat(path).catch(() => null);
	if (!info) return [];
	if (!info.isFile() || info.size > MAX_FILE_BYTES) return null;
	try {
		const parsed = fileSchema.safeParse(
			JSON.parse(await readFile(path, "utf8")),
		);
		return parsed.success ? parsed.data.requests : null;
	} catch {
		return null;
	}
}

export async function readVoormanRequests(
	path: string,
): Promise<VoormanRequest[]> {
	return (await readFileRequests(path)) ?? [];
}

/** Changes the requests under a lock; open ones stay, the oldest closed ones go past the limit. */
export async function updateVoormanRequests<T>(
	path: string,
	change: (requests: VoormanRequest[]) => {
		requests: VoormanRequest[];
		result: T;
	},
): Promise<T> {
	return withFileLock(
		path,
		async () => {
			let requests = await readFileRequests(path);
			if (requests === null) {
				await rename(path, `${path}.broken`);
				requests = [];
			}
			const { requests: next, result } = change(requests);
			const closed = next.filter(
				(request) => request.status !== "open" && request.status !== "taken",
			);
			const dropped = new Set(
				closed
					.sort(
						(a, b) =>
							(a.answeredAt ?? a.requestedAt) - (b.answeredAt ?? b.requestedAt),
					)
					.slice(0, Math.max(0, closed.length - MAX_CLOSED)),
			);
			const temp = `${path}.${randomUUID()}.tmp`;
			try {
				await writeFile(
					temp,
					`${JSON.stringify({ version: 1, requests: next.filter((request) => !dropped.has(request)) })}\n`,
				);
				await rename(temp, path);
			} catch (error) {
				await rm(temp, { force: true });
				throw error;
			}
			return result;
		},
		DEFAULT_LOCK_TIMING,
	);
}

const sameTarget = (a: VoormanRequest["target"], b: VoormanRequest["target"]) =>
	(a.repo ?? "").toLowerCase() === (b.repo ?? "").toLowerCase() &&
	(a.plan ?? null) === (b.plan ?? null) &&
	(a.phase ?? null) === (b.phase ?? null) &&
	(a.pr ?? null) === (b.pr ?? null) &&
	(a.head ?? null) === (b.head ?? null);

const sameList = (a: VoormanRequest["more"], b: VoormanRequest["more"]) =>
	(a ?? []).length === (b ?? []).length &&
	(a ?? []).every((item, index) => {
		const other = (b ?? [])[index];
		return !!other && sameTarget(item, other);
	});

/** An open request older than this no longer stands in the way of a new one. */
export const REQUEST_HOLD_MS = 60 * 60_000;

/** Adds a request unless the same id, or the same recent open request from another window, is there. */
export function addVoormanRequest(
	requests: VoormanRequest[],
	input: Pick<VoormanRequest, "id" | "kind" | "target" | "more">,
	now: number,
): { requests: VoormanRequest[]; result: VoormanRequest } {
	const known =
		requests.find((item) => item.id === input.id) ??
		requests.find(
			(item) =>
				(item.status === "open" || item.status === "taken") &&
				now - item.requestedAt < REQUEST_HOLD_MS &&
				item.kind === input.kind &&
				sameTarget(item.target, input.target) &&
				sameList(item.more, input.more),
		);
	if (known) return { requests, result: known };
	const added: VoormanRequest = {
		id: input.id,
		kind: input.kind,
		target: input.target,
		...(input.more?.length ? { more: input.more } : {}),
		requestedAt: now,
		status: "open",
	};
	return { requests: [...requests, added], result: added };
}

const NEXT_STATUS: Record<
	VoormanRequest["status"],
	VoormanRequest["status"][]
> = {
	open: ["taken", "done", "refused"],
	taken: ["done", "refused"],
	done: [],
	refused: [],
};

/** Open, then taken, then done or refused; a closed request stays closed. */
export function canAnswer(
	from: VoormanRequest["status"],
	to: VoormanRequest["status"],
): boolean {
	return NEXT_STATUS[from].includes(to);
}
