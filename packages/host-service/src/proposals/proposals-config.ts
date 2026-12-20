import { join } from "node:path";
import { z } from "zod";
import { readAccountFile, safeDir } from "./account-files";

/** `off` is the default: the For you tab shows nothing of proposals. */
export const PROPOSALS_MODES = [
	"off",
	"fixture",
	"read-only",
	"write",
] as const;
export type ProposalsMode = (typeof PROPOSALS_MODES)[number];

const configSchema = z.object({ mode: z.enum(PROPOSALS_MODES) });

/** Each organization runs its own host service, so each has its own folder. */
export function organizationDir(
	appHomeDir: string,
	organizationId: string,
): string {
	return safeDir(join(appHomeDir, "proposals"), organizationId);
}

/** A broken file keeps proposals off rather than guessing. */
export async function loadProposalsMode(
	dir: string,
): Promise<{ mode: ProposalsMode; problem: "config-invalid" | null }> {
	const read = await readAccountFile(join(dir, "proposals.json"), configSchema);
	if (read.kind === "ok") return { mode: read.value.mode, problem: null };
	return {
		mode: "off",
		problem: read.kind === "broken" ? "config-invalid" : null,
	};
}
