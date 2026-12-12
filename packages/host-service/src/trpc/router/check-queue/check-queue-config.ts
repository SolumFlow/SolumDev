import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { resolveProjectConfigDir } from "@superset/shared/project-config/dir";
import { z } from "zod";
import {
	type CheckQueueConfig,
	checkQueueConfigSchema,
} from "./check-queue-schema";

export const CHECK_QUEUE_CONFIG_FILE = "check-queue.json";
const TRUST_FILE = join("paradev", "check-queue-trust.json");

export type CheckQueueConfigRead =
	| { kind: "missing" }
	| { kind: "invalid"; reason: string }
	| { kind: "ok"; config: CheckQueueConfig; hash: string };

function insideCheckout(repoPath: string, path: string): boolean {
	const rel = relative(repoPath, resolve(repoPath, path));
	return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
}

function looksLikePath(arg: string): boolean {
	return arg.includes("/") || arg.startsWith(".");
}

/**
 * Every argument that names a file stays inside the checkout; the program is
 * a bare name found on PATH (`node`, `bash`) or a file inside the checkout.
 */
export function commandProblem(
	repoPath: string,
	argv: readonly string[],
): string | null {
	for (const arg of argv) {
		if (looksLikePath(arg) && !insideCheckout(repoPath, arg)) {
			return `"${arg}" lies outside the project`;
		}
	}
	return null;
}

export function configHash(config: CheckQueueConfig): string {
	return createHash("sha256").update(JSON.stringify(config)).digest("hex");
}

/** The project's queue commands, read from the main checkout's config dir. */
export async function readCheckQueueConfig(
	repoPath: string,
): Promise<CheckQueueConfigRead> {
	const path = join(resolveProjectConfigDir(repoPath), CHECK_QUEUE_CONFIG_FILE);
	let raw: string;
	try {
		raw = await readFile(path, "utf8");
	} catch {
		return { kind: "missing" };
	}
	let json: unknown;
	try {
		json = JSON.parse(raw);
	} catch {
		return { kind: "invalid", reason: `${CHECK_QUEUE_CONFIG_FILE} is no JSON` };
	}
	const parsed = checkQueueConfigSchema.safeParse(json);
	if (!parsed.success) {
		return {
			kind: "invalid",
			reason: `${CHECK_QUEUE_CONFIG_FILE}: ${parsed.error.issues[0]?.message ?? "invalid"}`,
		};
	}
	for (const argv of Object.values(parsed.data)) {
		if (!argv) continue;
		const problem = commandProblem(repoPath, argv);
		if (problem) return { kind: "invalid", reason: problem };
	}
	return { kind: "ok", config: parsed.data, hash: configHash(parsed.data) };
}

const trustSchema = z.object({ hash: z.string(), at: z.number() });

export function trustFilePath(commonGitDir: string): string {
	return join(commonGitDir, TRUST_FILE);
}

/** The hash of the commands the user allowed, kept outside the repository's own files. */
export async function readTrustedHash(path: string): Promise<string | null> {
	try {
		const parsed = trustSchema.safeParse(
			JSON.parse(await readFile(path, "utf8")),
		);
		return parsed.success ? parsed.data.hash : null;
	} catch {
		return null;
	}
}

export async function writeTrustedHash(
	path: string,
	hash: string,
): Promise<void> {
	await mkdir(dirname(path), { recursive: true });
	const temp = `${path}.${process.pid}.tmp`;
	await writeFile(temp, JSON.stringify({ hash, at: Date.now() }));
	await rename(temp, path);
}
