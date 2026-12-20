import type { ApiClient } from "../types";
import { httpsUrl } from "../utils/https-url";

/** Short, because the user answers in Linear and then comes back here. */
export const LINKED_ACTIONS_TTL_MS = 60_000;
const MAX_PAGES = 10;
/** The others still show their title and link. */
const MAX_DESCRIPTIONS = 20;

export interface LinkedAction {
	identifier: string;
	title: string;
	url: string;
	createdAt: string;
	updatedAt: string;
	description: string | null;
}

export interface LinkedActions {
	/** With `unreachable` the items are those of `readAt`. */
	problem: "no-access" | "unreachable" | null;
	readAt: number | null;
	items: LinkedAction[];
}

interface Kept {
	label: string;
	readAt: number;
	items: LinkedAction[];
}

const NO_ACCESS_CODES = ["PRECONDITION_FAILED", "UNAUTHORIZED", "FORBIDDEN"];

function isNoAccess(error: unknown): boolean {
	const code = (error as { data?: { code?: string } } | null)?.data?.code;
	return code !== undefined && NO_ACCESS_CODES.includes(code);
}

function isLinearUrl(url: string): boolean {
	return (
		httpsUrl.safeParse(url).success && new URL(url).hostname === "linear.app"
	);
}

/**
 * Reads the user's open Linear issues with one label, over the user's own
 * connection at the API. It writes nothing, to Linear or to disk.
 */
export class LinkedActionReader {
	private kept: Kept | null = null;
	private reading: { label: string; done: Promise<Kept> } | null = null;

	constructor(
		private readonly api: ApiClient,
		private readonly organizationId: string,
		private readonly now: () => number = Date.now,
	) {}

	async read(
		label: string,
		{ fresh = false }: { fresh?: boolean } = {},
	): Promise<LinkedActions> {
		if (this.kept && this.kept.label !== label) this.clear();
		const kept = this.kept;
		if (kept && !fresh && this.now() - kept.readAt < LINKED_ACTIONS_TTL_MS) {
			return { problem: null, readAt: kept.readAt, items: kept.items };
		}
		const reading =
			this.reading?.label === label
				? this.reading
				: { label, done: this.fetch(label, kept?.items ?? []) };
		this.reading = reading;
		try {
			const read = await reading.done;
			if (this.reading === reading) this.kept = read;
			return { problem: null, readAt: read.readAt, items: read.items };
		} catch (error) {
			if (isNoAccess(error)) {
				this.clear();
				return { problem: "no-access", readAt: null, items: [] };
			}
			return {
				problem: "unreachable",
				readAt: this.kept?.readAt ?? null,
				items: this.kept?.items ?? [],
			};
		} finally {
			if (this.reading === reading) this.reading = null;
		}
	}

	clear(): void {
		this.kept = null;
		this.reading = null;
	}

	private async fetch(label: string, known: LinkedAction[]): Promise<Kept> {
		const readAt = this.now();
		const { linear } = this.api.integration;
		const organizationId = this.organizationId;
		const found: Omit<LinkedAction, "description">[] = [];
		let cursor: string | null = null;
		for (let page = 0; page < MAX_PAGES; page++) {
			const answer: Awaited<ReturnType<typeof linear.issues.query>> =
				await linear.issues.query({
					organizationId,
					status: "unstarted",
					assignee: "me",
					cursor,
				});
			for (const issue of answer.issues) {
				if (!issue.labels.some(({ name }) => name === label)) continue;
				if (!isLinearUrl(issue.url)) continue;
				const { identifier, title, url, createdAt, updatedAt } = issue;
				found.push({ identifier, title, url, createdAt, updatedAt });
			}
			cursor = answer.nextCursor;
			if (!cursor) break;
		}
		found.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
		const items = await Promise.all(
			found.map(async (action, index) => {
				const same = known.find(
					(one) =>
						one.identifier === action.identifier &&
						one.updatedAt === action.updatedAt,
				);
				if (same) return same;
				if (index >= MAX_DESCRIPTIONS) return { ...action, description: null };
				const { description } = await linear.issue.query({
					organizationId,
					issueId: action.identifier,
				});
				return { ...action, description };
			}),
		);
		return { label, readAt, items };
	}
}
