import { execFile } from "node:child_process";
import { cpus, freemem, loadavg, totalmem } from "node:os";
import type { MachineReading } from "../coordinator/round-inputs";

function memoryPressureFree(): Promise<number | null> {
	return new Promise((resolve) => {
		execFile(
			"/usr/bin/memory_pressure",
			["-Q"],
			{ timeout: 5_000 },
			(error, stdout) => {
				if (error) return resolve(null);
				const match = /free percentage:\s*(\d+)%/i.exec(String(stdout));
				resolve(match ? Number(match[1]) : null);
			},
		);
	});
}

/**
 * Free memory as macOS reports it to `memory_pressure`, which counts what it can give back;
 * `os.freemem` counts only untouched pages and reads far too low there.
 */
export async function readMachine(now: number): Promise<MachineReading> {
	const free =
		process.platform === "darwin"
			? await memoryPressureFree()
			: Math.round((freemem() / totalmem()) * 100);
	return {
		freeMemoryPercent: free,
		load15: loadavg()[2] ?? null,
		cores: cpus().length || 1,
		measuredAt: now,
	};
}
