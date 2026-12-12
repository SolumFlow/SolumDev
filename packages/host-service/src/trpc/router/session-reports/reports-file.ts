import { randomUUID } from "node:crypto";
import {
	mkdir,
	readdir,
	readFile,
	rename,
	stat,
	unlink,
	writeFile,
} from "node:fs/promises";
import { dirname, join } from "node:path";
import { TRPCError } from "@trpc/server";
import {
	DEFAULT_LOCK_TIMING,
	type LockTiming,
	withFileLock,
} from "../session-actions/actions-file";
import { REPORT_ID_PATTERN, type Report, reportSchema } from "./report-schema";

export const REPORTS_DIR = "paradev/reports";
export const MAX_REPORTS = 30;
export const MAX_REPORT_FILE_BYTES = 512 * 1024;

export function reportsDirPath(commonGitDir: string): string {
	return join(commonGitDir, REPORTS_DIR);
}

function reportPath(dir: string, id: string): string {
	if (!REPORT_ID_PATTERN.test(id)) throw new Error(`Not a report id: ${id}`);
	return join(dir, `${id}.json`);
}

async function readReport(path: string): Promise<Report | null> {
	const info = await stat(path).catch(() => null);
	if (!info?.isFile() || info.size > MAX_REPORT_FILE_BYTES) return null;
	try {
		const parsed = reportSchema.safeParse(
			JSON.parse(await readFile(path, "utf8")),
		);
		return parsed.success ? parsed.data : null;
	} catch {
		return null;
	}
}

/** Every report in the folder, newest first. A file that cannot be read is left out. */
export async function readReports(dir: string): Promise<Report[]> {
	const names = await readdir(dir).catch(() => [] as string[]);
	const reports = await Promise.all(
		names
			.filter((name) => name.endsWith(".json"))
			.map((name) => readReport(join(dir, name))),
	);
	return reports
		.filter((report): report is Report => report !== null)
		.sort((a, b) => b.createdAt - a.createdAt);
}

async function writeReport(dir: string, report: Report): Promise<void> {
	const path = reportPath(dir, report.id);
	await mkdir(dirname(path), { recursive: true });
	const text = `${JSON.stringify(report, null, "\t")}\n`;
	if (Buffer.byteLength(text) > MAX_REPORT_FILE_BYTES) {
		throw new TRPCError({
			code: "PAYLOAD_TOO_LARGE",
			message: `The report is larger than ${MAX_REPORT_FILE_BYTES / 1024} KB`,
		});
	}
	const temporary = `${path}.${randomUUID()}.tmp`;
	await writeFile(temporary, text);
	await rename(temporary, path);
}

/**
 * Changes the reports of one project under one lock, writes what `change`
 * returns, and keeps the newest `MAX_REPORTS` plus every answer that still
 * waits for a session.
 */
export async function updateReports<T>(
	dir: string,
	change: (reports: Report[]) => Promise<{ write: Report[]; result: T }>,
	lock: LockTiming = DEFAULT_LOCK_TIMING,
): Promise<T> {
	await mkdir(dir, { recursive: true });
	return withFileLock(
		join(dir, "reports"),
		async () => {
			const before = await readReports(dir);
			const { write, result } = await change(before);
			for (const report of write) await writeReport(dir, report);
			const after = await readReports(dir);
			for (const [index, report] of after.entries()) {
				const kept = index < MAX_REPORTS || report.reply?.delivered === false;
				if (!kept) {
					await unlink(reportPath(dir, report.id)).catch(() => undefined);
				}
			}
			return result;
		},
		lock,
	);
}
