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

const configSchema = z.object({
	mode: z.enum(PROPOSALS_MODES),
	/** Which Linear issues ask about a proposal, for `read-only`. */
	linear: z.object({ label: z.string().trim().min(1).max(100) }).optional(),
});

export interface ProposalsConfig {
	mode: ProposalsMode;
	linearLabel: string | null;
	problem: "config-invalid" | null;
}

/** Each organization runs its own host service, so each has its own folder. */
export function organizationDir(
	appHomeDir: string,
	organizationId: string,
): string {
	return safeDir(join(appHomeDir, "proposals"), organizationId);
}

/** A broken file keeps proposals off rather than guessing. */
export async function loadProposalsConfig(
	dir: string,
): Promise<ProposalsConfig> {
	const read = await readAccountFile(join(dir, "proposals.json"), configSchema);
	if (read.kind === "ok") {
		const { mode, linear } = read.value;
		return { mode, linearLabel: linear?.label ?? null, problem: null };
	}
	return {
		mode: "off",
		linearLabel: null,
		problem: read.kind === "broken" ? "config-invalid" : null,
	};
}
