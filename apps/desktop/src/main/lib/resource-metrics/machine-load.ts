import { execFile } from "node:child_process";
import os from "node:os";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export interface MachineLoad {
	freeMemoryPercent: number;
	loadAverage15m: number;
	cpuCoreCount: number;
}

/**
 * On macOS `os.freemem()` leaves out inactive and purgeable memory and reads a
 * few percent on a healthy machine. `kern.memorystatus_level` is the figure
 * `memory_pressure` prints as "System-wide memory free percentage".
 */
async function readFreeMemoryPercent(): Promise<number> {
	if (process.platform === "darwin") {
		try {
			const { stdout } = await execFileAsync(
				"sysctl",
				["-n", "kern.memorystatus_level"],
				{ timeout: 2000 },
			);
			const level = Number.parseInt(stdout.trim(), 10);
			if (Number.isFinite(level) && level >= 0 && level <= 100) return level;
		} catch {}
	}
	const total = os.totalmem();
	return total > 0 ? Math.round((os.freemem() / total) * 100) : 0;
}

export async function readMachineLoad(): Promise<MachineLoad> {
	return {
		freeMemoryPercent: await readFreeMemoryPercent(),
		loadAverage15m: Math.round(os.loadavg()[2] * 10) / 10,
		cpuCoreCount: Math.max(1, os.cpus().length),
	};
}
