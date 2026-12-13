import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { z } from "zod";
import {
	DEFAULT_WEEKLY_USAGE_TABLE,
	type WeeklyUsageTable,
} from "../decide/capacity-from-weekly-usage";

/** `off` is the default: the loop does not run. No mode hands out real work in this build. */
export const PLANNER_MODES = ["off", "read-only", "simulation"] as const;
export type PlannerMode = (typeof PLANNER_MODES)[number];

const four = z.tuple([z.number(), z.number(), z.number(), z.number()]);

const configSchema = z.object({
	mode: z.enum(PLANNER_MODES).default("off"),
	weeklyUsage: z
		.object({
			limits: four.optional(),
			mostBelow: four.optional(),
			unknownMost: z.number().int().min(0).max(20).optional(),
			staleAfterMinutes: z.number().min(1).max(240).optional(),
		})
		.default({}),
	maxOwnTotal: z.number().int().min(0).max(20).default(5),
	maxLivePerPlan: z.number().int().min(1).max(10).default(2),
	machine: z
		.object({
			minFreeMemoryPercent: z.number().min(0).max(100).default(15),
			maxLoadPerCore: z.number().min(0.1).max(20).default(1.5),
		})
		.default({ minFreeMemoryPercent: 15, maxLoadPerCore: 1.5 }),
	monitor: z
		.object({
			noRunnerMinutes: z.number().min(1).max(600).default(20),
			serverQueueMinutes: z.number().min(1).max(600).default(45),
			noProgressMinutes: z.number().min(1).max(600).default(15),
		})
		.default({
			noRunnerMinutes: 20,
			serverQueueMinutes: 45,
			noProgressMinutes: 15,
		}),
	testsPerProject: z
		.record(
			z.string().min(1).max(200),
			z.array(z.string().min(1).max(200)).max(100),
		)
		.default({}),
	uncertainMinutes: z
		.number()
		.min(1)
		.max(24 * 60)
		.default(30),
	snapshotMaxAgeMinutes: z.number().min(1).max(240).default(10),
	checkIntervalMinutes: z.number().min(1).max(60).default(2),
});

export interface PlannerConfig {
	mode: PlannerMode;
	weeklyUsage: WeeklyUsageTable;
	maxOwnTotal: number;
	maxLivePerPlan: number;
	machine: { minFreeMemoryPercent: number; maxLoadPerCore: number };
	monitor: { noRunnerMs: number; serverQueueMs: number; noProgressMs: number };
	testsPerProject: Record<string, string[]>;
	uncertainTimeoutMs: number;
	snapshotMaxAgeMs: number;
	checkIntervalMs: number;
}

export function plannerConfigFrom(raw: unknown): PlannerConfig {
	const parsed = configSchema.parse(raw ?? {});
	const usage = parsed.weeklyUsage;
	return {
		mode: parsed.mode,
		weeklyUsage: {
			limits: usage.limits ?? DEFAULT_WEEKLY_USAGE_TABLE.limits,
			mostBelow: usage.mostBelow ?? DEFAULT_WEEKLY_USAGE_TABLE.mostBelow,
			unknownMost: usage.unknownMost ?? DEFAULT_WEEKLY_USAGE_TABLE.unknownMost,
			staleAfterMs: (usage.staleAfterMinutes ?? 30) * 60_000,
		},
		maxOwnTotal: parsed.maxOwnTotal,
		maxLivePerPlan: parsed.maxLivePerPlan,
		machine: parsed.machine,
		monitor: {
			noRunnerMs: parsed.monitor.noRunnerMinutes * 60_000,
			serverQueueMs: parsed.monitor.serverQueueMinutes * 60_000,
			noProgressMs: parsed.monitor.noProgressMinutes * 60_000,
		},
		testsPerProject: parsed.testsPerProject,
		uncertainTimeoutMs: parsed.uncertainMinutes * 60_000,
		snapshotMaxAgeMs: parsed.snapshotMaxAgeMinutes * 60_000,
		checkIntervalMs: parsed.checkIntervalMinutes * 60_000,
	};
}

export const DEFAULT_PLANNER_CONFIG = plannerConfigFrom({});

export interface PlannerPaths {
	dir: string;
	configFile: string;
	db: string;
	simDb: string;
	alarmFile: string;
}

export function plannerPaths(
	appHomeDir: string,
	env: Record<string, string | undefined> = process.env,
): PlannerPaths {
	const dir = env.PLANNER_DIR?.trim() || join(appHomeDir, "planner");
	return {
		dir,
		configFile: join(dir, "planner.json"),
		db: env.PLANNER_DB_PATH?.trim() || join(dir, "planner.db"),
		simDb: env.PLANNER_SIM_DB_PATH?.trim() || join(dir, "planner-sim.db"),
		alarmFile: join(dir, "planner-alarm.json"),
	};
}

/**
 * planner.json, then `PLANNER_MODE` from the environment the app started with. A broken
 * file keeps the planner off rather than guessing.
 */
export async function loadPlannerConfig(
	paths: PlannerPaths,
	env: Record<string, string | undefined> = process.env,
): Promise<{ config: PlannerConfig; problem: string | null }> {
	let raw: unknown = {};
	let problem: string | null = null;
	try {
		raw = JSON.parse(await readFile(paths.configFile, "utf8"));
	} catch (error) {
		if ((error as { code?: string }).code !== "ENOENT") {
			problem = "planner-config-unreadable";
		}
	}
	let config: PlannerConfig;
	try {
		config = plannerConfigFrom(raw);
	} catch {
		return {
			config: DEFAULT_PLANNER_CONFIG,
			problem: "planner-config-invalid",
		};
	}
	if (problem) return { config: DEFAULT_PLANNER_CONFIG, problem };
	const pinned = pinnedMode(env);
	if (pinned) config = { ...config, mode: pinned };
	return { config, problem };
}

export const pinnedMode = (
	env: Record<string, string | undefined> = process.env,
): PlannerMode | null => {
	const fromEnv = env.PLANNER_MODE?.trim();
	return fromEnv && (PLANNER_MODES as readonly string[]).includes(fromEnv)
		? (fromEnv as PlannerMode)
		: null;
};

/**
 * Sets the mode in planner.json and keeps every other setting. False when the file is there
 * and cannot be read as settings: a broken file is the owner's to repair, not to overwrite.
 */
export async function writePlannerMode(
	paths: PlannerPaths,
	mode: PlannerMode,
): Promise<boolean> {
	let raw: Record<string, unknown> = {};
	try {
		const parsed: unknown = JSON.parse(
			await readFile(paths.configFile, "utf8"),
		);
		if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
			return false;
		}
		raw = parsed as Record<string, unknown>;
		plannerConfigFrom(raw);
	} catch (error) {
		if ((error as { code?: string }).code !== "ENOENT") return false;
	}
	await mkdir(dirname(paths.configFile), { recursive: true, mode: 0o700 });
	const temp = `${paths.configFile}.${randomUUID()}.tmp`;
	await writeFile(temp, `${JSON.stringify({ ...raw, mode }, null, "\t")}\n`, {
		mode: 0o600,
	});
	await rename(temp, paths.configFile);
	return true;
}
