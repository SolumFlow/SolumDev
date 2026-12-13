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
	path: string;
	args: string[];
}

export const PRODUCER_COMMANDS: Record<string, ProducerCommand> = {
	"crm-test": {
		projectId: "crm-test",
		path: ".claude/skills/voorman/scripts/planning-snapshot.mjs",
		args: ["--json"],
	},
};

const trustSchema = z.object({
	version: z.literal(1),
	producers: z.record(
		z.string().min(1).max(200),
		z.object({
			commit: z.string().regex(/^[0-9a-f]{40}$/),
			path: z.string().min(1).max(400),
			blob: z.string().regex(/^[0-9a-f]{40,64}$/),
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
	let current: z.infer<typeof trustSchema> = { version: 1, producers: {} };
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

const IMPORT_PATTERNS = [
	/\bimport\s+(?:[\s\S]*?\s+from\s+)?["']([^"']+)["']/g,
	/\bexport\s+[\s\S]*?\s+from\s+["']([^"']+)["']/g,
	/\bimport\s*\(\s*([^)]*)\)/g,
	/\brequire\s*\(\s*([^)]*)\)/g,
];

/** A producer may import `node:` modules only, so the blob that was checked is all that runs. */
export function onlyNodeImports(source: string): boolean {
	for (const pattern of IMPORT_PATTERNS) {
		for (const match of source.matchAll(pattern)) {
			const specifier = (match[1] ?? "").trim();
			const literal = /^["']([^"']+)["']$/.exec(specifier)?.[1] ?? specifier;
			if (!literal.startsWith("node:")) return false;
		}
	}
	return true;
}
