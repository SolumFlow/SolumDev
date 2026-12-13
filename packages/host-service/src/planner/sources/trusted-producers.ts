import { randomUUID } from "node:crypto";
import { chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { z } from "zod";

/**
 * The fixed command per linked project. It lives in SolumDev, never in the project,
 * an issue, a PR or a branch.
 */
export interface ProducerCommand {
	projectId: string;
	/** The script, relative to the repository. Its folder is what gets trusted and runs. */
	path: string;
	args: string[];
	/** The script reads the checkout of this branch. Without one it reads the main clone. */
	checkoutBranch?: string;
	/** What the script needs, beside git, to find the project from outside its checkout. */
	env?: (checkout: string) => Record<string, string>;
	timeoutMs?: number;
}

export const PRODUCER_COMMANDS: Record<string, ProducerCommand> = {
	"crm-test": {
		projectId: "crm-test",
		path: ".claude/skills/voorman/scripts/planning-snapshot.mjs",
		args: ["--json"],
		checkoutBranch: "dev",
		env: (checkout) => ({ VOORMAN_REPO_DIR: checkout }),
		timeoutMs: 180_000,
	},
};

const trustSchema = z.object({
	version: z.literal(2),
	producers: z.record(
		z.string().min(1).max(200),
		z.object({
			commit: z.string().regex(/^[0-9a-f]{40,64}$/),
			path: z.string().min(1).max(400),
			/** The git tree of the script's folder at that commit: every file in it, by content. */
			tree: z.string().regex(/^[0-9a-f]{40,64}$/),
			trustedAt: z.string().min(1),
		}),
	),
});

export type TrustedProducer = z.infer<typeof trustSchema>["producers"][string];

export function trustFilePath(plannerDir: string): string {
	return join(plannerDir, "trusted-producers.json");
}

export async function readTrustedProducer(
	plannerDir: string,
	projectId: string,
): Promise<TrustedProducer | null> {
	try {
		const parsed = trustSchema.safeParse(
			JSON.parse(await readFile(trustFilePath(plannerDir), "utf8")),
		);
		return parsed.success ? (parsed.data.producers[projectId] ?? null) : null;
	} catch {
		return null;
	}
}

/** Only Tim's own trust command writes this; never the planner's command route. */
export async function writeTrustedProducer(
	plannerDir: string,
	projectId: string,
	producer: TrustedProducer,
): Promise<void> {
	const path = trustFilePath(plannerDir);
	await mkdir(dirname(path), { recursive: true, mode: 0o700 });
	let current: z.infer<typeof trustSchema> = { version: 2, producers: {} };
	try {
		const parsed = trustSchema.safeParse(
			JSON.parse(await readFile(path, "utf8")),
		);
		if (parsed.success) current = parsed.data;
	} catch {}
	current.producers[projectId] = producer;
	const temp = `${path}.${randomUUID()}.tmp`;
	await writeFile(temp, `${JSON.stringify(current, null, "\t")}\n`, {
		mode: 0o600,
	});
	await rename(temp, path);
	await chmod(path, 0o600);
}
