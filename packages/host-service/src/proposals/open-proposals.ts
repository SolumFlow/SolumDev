import { FixtureProposalSource } from "./fixture-proposal-source";
import { ProposalService } from "./proposal-service";
import {
	loadProposalsMode,
	organizationDir,
	type ProposalsMode,
} from "./proposals-config";

export type ProposalsProblem = "config-invalid" | "source-unavailable" | null;

export interface OpenProposals {
	mode: ProposalsMode;
	problem: ProposalsProblem;
	/** Null when no source is connected in this mode. */
	service: ProposalService | null;
}

/** Read on every call, so that a change of the mode needs no restart. */
export async function openProposals(
	appHomeDir: string,
	organizationId: string,
): Promise<OpenProposals> {
	const dir = organizationDir(appHomeDir, organizationId);
	const { mode, problem } = await loadProposalsMode(dir);
	if (mode === "fixture") {
		const service = new ProposalService(dir, new FixtureProposalSource(dir));
		return { mode, problem, service };
	}
	return {
		mode,
		problem: mode === "off" ? problem : "source-unavailable",
		service: null,
	};
}
