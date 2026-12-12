import {
	type FrontmatterValue,
	parsePlanFrontmatter,
} from "./parse-plan-frontmatter";

export interface PlanPhase {
	n: number;
	title: string;
	/** As written in the file; "unknown" when the file has no status. */
	status: string;
	file: string;
	/** The phase's own tracker issue, when its file names one. */
	issue?: string | null;
	/** Phases this one waits for, from `dependencies: [1, 2]`. */
	dependencies?: number[];
}

export interface PlanRecord {
	/** The plan's folder name. */
	key: string;
	title: string;
	description: string | null;
	status: string;
	created: string | null;
	updated: string | null;
	/** The `branch` the plan names, if any. */
	branch: string | null;
	/** The tracker issue the plan names, such as `SOL-3308`. */
	issue?: string | null;
	phases: PlanPhase[];
}

export interface PlanSourceFile {
	/** Repository-relative, for example `plans/<folder>/phase-01-x.md`. */
	path: string;
	content: string;
}

/** `plans/<folder>/plan.md` and `plans/<folder>/phase-*.md`, also under `plans/local/`. */
export const PLAN_FILE_PATTERN =
	/^plans\/(?:local\/)?([^/]+)\/(plan\.md|phase-[^/]+\.md)$/;

const IGNORED_FOLDERS = new Set(["archief", "archive", "reports", "local"]);

function text(value: FrontmatterValue | undefined): string | null {
	if (typeof value === "string") return value.trim() || null;
	if (typeof value === "number") return String(value);
	return null;
}

/** `in_progress`, `In-Progress` and `complete` read as the statuses they mean. */
export function normalizeStatus(value: string | null): string {
	if (!value) return "unknown";
	const normal = value.toLowerCase().replaceAll("_", "-");
	return normal === "complete" ? "completed" : normal;
}

function phaseNumbers(value: FrontmatterValue | undefined): number[] {
	const items = Array.isArray(value) ? value : value == null ? [] : [value];
	return items
		.map((item) => Number(item))
		.filter((item) => Number.isInteger(item) && item >= 0);
}

function phaseNumber(
	value: FrontmatterValue | undefined,
	fileName: string,
): number | null {
	if (typeof value === "number" && Number.isInteger(value)) return value;
	const fromName = /^phase-(\d+)/.exec(fileName)?.[1];
	return fromName ? Number(fromName) : null;
}

export function planFolderOf(path: string): string | null {
	const match = PLAN_FILE_PATTERN.exec(path);
	const folder = match?.[1];
	return folder && !IGNORED_FOLDERS.has(folder) ? folder : null;
}

/** Plans by folder. A folder without `plan.md` is not a plan. */
export function buildPlansFromFiles(
	files: PlanSourceFile[],
): Map<string, PlanRecord> {
	const plans = new Map<string, PlanRecord>();
	const phases = new Map<string, PlanPhase[]>();
	for (const file of files) {
		const match = PLAN_FILE_PATTERN.exec(file.path);
		const key = planFolderOf(file.path);
		const fileName = match?.[2];
		if (!key || !fileName) continue;
		const parsed = parsePlanFrontmatter(file.content);
		if (fileName === "plan.md") {
			plans.set(key, {
				key,
				title: text(parsed.fields.title) ?? parsed.heading ?? key,
				description: text(parsed.fields.description),
				status: normalizeStatus(text(parsed.fields.status)),
				created: text(parsed.fields.created),
				updated: text(parsed.fields.updated),
				branch: text(parsed.fields.branch),
				issue: text(parsed.fields.issue),
				phases: [],
			});
			continue;
		}
		const n = phaseNumber(parsed.fields.phase, fileName);
		if (n === null) continue;
		const list = phases.get(key) ?? [];
		list.push({
			n,
			title: text(parsed.fields.title) ?? parsed.heading ?? fileName,
			status: normalizeStatus(text(parsed.fields.status)),
			file: file.path,
			issue: text(parsed.fields.issue),
			dependencies: phaseNumbers(parsed.fields.dependencies),
		});
		phases.set(key, list);
	}
	for (const [key, plan] of plans) {
		plan.phases = (phases.get(key) ?? []).sort((a, b) => a.n - b.n);
	}
	return plans;
}
