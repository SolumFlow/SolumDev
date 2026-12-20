import { join } from "node:path";
import { z } from "zod";
import { readAccountFile, updateAccountFile } from "../proposals/account-files";
import {
	evidenceSchema,
	ORDER_STATES,
	reportCauseSchema,
	reportSchema,
} from "./order-status-report";
import {
	existingWorkSchema,
	technicalOrderSchema,
} from "./technical-order-schema";

const progressSchema = z.object({
	state: z.enum(ORDER_STATES),
	cause: reportCauseSchema,
	evidence: evidenceSchema,
	at: z.number(),
});

const entrySchema = z.object({
	assignmentId: z.string(),
	order: technicalOrderSchema,
	work: existingWorkSchema.nullable(),
	tickets: z.array(z.string()),
	phase: z.enum([
		/** A newer version, until a colleague chooses it. */
		"waiting",
		"active",
		/** Must be stopped before `nextId` may start. */
		"stopping",
		"done",
		"replaced",
	]),
	nextId: z.string().nullable(),
	progress: progressSchema.nullable(),
	/** The last news of a version that was already replaced. */
	late: z.array(progressSchema),
	reports: z.array(reportSchema.extend({ deliveredAt: z.number().nullable() })),
});

const registerSchema = z.object({ entries: z.array(entrySchema) });

export type RegisterEntry = z.infer<typeof entrySchema>;

/**
 * Remembers which order came in and what was reported. It divides no work and
 * knows no capacity. Unreadable is an error and never empty: everything in it
 * would start again.
 */
export class OrderRegister {
	private readonly path: string;

	constructor(dir: string) {
		this.path = join(dir, "order-register.json");
	}

	async entries(): Promise<RegisterEntry[]> {
		const read = await readAccountFile(this.path, registerSchema);
		if (read.kind === "broken") {
			throw new Error("order-register.json cannot be read");
		}
		return read.kind === "ok" ? read.value.entries : [];
	}

	update<R>(
		change: (entries: RegisterEntry[]) => {
			entries: RegisterEntry[];
			result: R;
		},
	): Promise<R> {
		return updateAccountFile(
			this.path,
			registerSchema,
			{ entries: [] },
			(value) => {
				const { entries, result } = change(value.entries);
				return { value: { entries }, result };
			},
			{ whenBroken: "throw" },
		);
	}

	change(
		assignmentId: string,
		change: (entry: RegisterEntry) => RegisterEntry,
	): Promise<void> {
		return this.update((entries) => ({
			entries: entries.map((entry) =>
				entry.assignmentId === assignmentId ? change(entry) : entry,
			),
			result: undefined,
		}));
	}
}
