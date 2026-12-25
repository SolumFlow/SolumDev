import { rm } from "node:fs/promises";
import { join } from "node:path";
import { resolveAppHomeDir } from "@superset/agent-setup/paths";

/**
 * The notify hook skips a tool report that repeats the last one, and keeps
 * that last one in this directory (`notify-hook.template.sh`). When the host
 * changes a terminal's status itself, the next report must come through.
 */
export async function forgetAgentHookReports(
	terminalIds: string[],
	homeDir = resolveAppHomeDir(),
): Promise<void> {
	await Promise.all(
		terminalIds
			.filter((terminalId) => /^[\w-]+$/.test(terminalId))
			.map((terminalId) =>
				rm(join(homeDir, "agent-hook-reports", terminalId), {
					force: true,
				}).catch(() => {}),
			),
	);
}
