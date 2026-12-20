import { randomUUID } from "node:crypto";
import {
	chmod,
	mkdir,
	readdir,
	readFile,
	rename,
	rm,
	stat,
	writeFile,
} from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import type { z } from "zod";
import {
	DEFAULT_LOCK_TIMING,
	withFileLock,
} from "../trpc/router/session-actions/actions-file";
import { SAFE_ID } from "./proposal-schema";

export const MAX_FILE_BYTES = 1024 * 1024;
const BROKEN = ".broken";

/** Every part comes from outside, so a part that could leave the folder is refused. */
export function safeDir(root: string, ...parts: string[]): string {
	for (const part of parts) {
		if (!SAFE_ID.test(part)) throw new Error("Not a safe folder name");
	}
	return join(root, ...parts);
}

export type FileRead<T> =
	| { kind: "missing" }
	| { kind: "broken" }
	| { kind: "ok"; value: T };

export async function readAccountFile<S extends z.ZodType>(
	path: string,
	schema: S,
): Promise<FileRead<z.output<S>>> {
	try {
		const info = await stat(path);
		if (!info.isFile() || info.size > MAX_FILE_BYTES) return { kind: "broken" };
		const parsed = schema.safeParse(JSON.parse(await readFile(path, "utf8")));
		return parsed.success
			? { kind: "ok", value: parsed.data }
			: { kind: "broken" };
	} catch (error) {
		return (error as NodeJS.ErrnoException).code === "ENOENT"
			? { kind: "missing" }
			: { kind: "broken" };
	}
}

/** A file over the limit could not be read back, so the old one stays instead. */
async function writePrivate(path: string, value: unknown): Promise<void> {
	const content = `${JSON.stringify(value, null, "\t")}\n`;
	if (Buffer.byteLength(content) > MAX_FILE_BYTES) {
		throw new Error(`${basename(path)} would become too large`);
	}
	const temporary = `${path}.${randomUUID()}.tmp`;
	await writeFile(temporary, content, { mode: 0o600 });
	await rename(temporary, path);
}

const inFlight = new Map<string, Promise<unknown>>();

function oneAtATime<T>(path: string, run: () => Promise<T>): Promise<T> {
	const task = (inFlight.get(path) ?? Promise.resolve()).then(run);
	const settled = task
		.catch(() => undefined)
		.finally(() => {
			if (inFlight.get(path) === settled) inFlight.delete(path);
		});
	inFlight.set(path, settled);
	return task;
}

/**
 * Read, change and write one file, with one writer at a time here and across
 * processes. A file that cannot be read is kept under a name with the time, or
 * left alone with an error when an empty one would do harm.
 */
export function updateAccountFile<S extends z.ZodType, R>(
	path: string,
	schema: S,
	empty: z.output<S>,
	change: (value: z.output<S>) => { value: z.output<S>; result: R },
	{ whenBroken = "set-aside" }: { whenBroken?: "set-aside" | "throw" } = {},
): Promise<R> {
	return oneAtATime(path, async () => {
		await mkdir(dirname(path), { recursive: true, mode: 0o700 });
		await chmod(dirname(path), 0o700);
		return withFileLock(
			path,
			async () => {
				const read = await readAccountFile(path, schema);
				if (read.kind === "broken") {
					if (whenBroken === "throw") {
						throw new Error(`${basename(path)} cannot be read`);
					}
					await rename(path, `${path}.${Date.now()}${BROKEN}`);
				}
				const changed = change(read.kind === "ok" ? read.value : empty);
				await writePrivate(path, changed.value);
				return changed.result;
			},
			DEFAULT_LOCK_TIMING,
		);
	});
}

async function copiesOf(path: string, suffix: string): Promise<string[]> {
	const names = await readdir(dirname(path)).catch(() => [] as string[]);
	return names
		.filter(
			(name) => name.startsWith(`${basename(path)}.`) && name.endsWith(suffix),
		)
		.map((name) => join(dirname(path), name));
}

/** True while an unreadable copy waits for the user to see it. */
export async function hasBrokenCopy(path: string): Promise<boolean> {
	return (await copiesOf(path, BROKEN)).length > 0;
}

/** The user saw the notice; the copy stays for whoever looks into it. */
export async function acknowledgeBrokenCopies(path: string): Promise<void> {
	for (const copy of await copiesOf(path, BROKEN)) {
		await rename(copy, `${copy}.seen`);
	}
}

export function removeAccountFile(path: string): Promise<void> {
	return oneAtATime(path, async () => {
		const info = await stat(dirname(path)).catch(() => null);
		if (!info) return;
		await withFileLock(
			path,
			async () => {
				const copies = [
					...(await copiesOf(path, BROKEN)),
					...(await copiesOf(path, `${BROKEN}.seen`)),
				];
				for (const file of [path, ...copies]) await rm(file, { force: true });
			},
			DEFAULT_LOCK_TIMING,
		);
	});
}
