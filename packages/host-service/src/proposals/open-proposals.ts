import { FixtureProposalSource } from "./fixture-proposal-source";
import { ProposalService } from "./proposal-service";
import {
	loadProposalsConfig,
	organizationDir,
	type ProposalsMode,
} from "./proposals-config";
import { ResearchRounds } from "./research-rounds";

export type ProposalsProblem = "config-invalid" | "source-unavailable" | null;

export interface OpenProposals {
	mode: ProposalsMode;
	problem: ProposalsProblem;
	/** Null when no source is connected in this mode. */
	service: ProposalService | null;
	/** Set while the proposals are decided on in Linear; the app then only reads. */
	linearLabel: string | null;
	/** In every mode: a research round is reserved, also when nothing is shown. */
	rounds: ResearchRounds;
}

/** Read on every call, so that a change of the mode needs no restart. */
export async function openProposals(
	appHomeDir: string,
	organizationId: string,
): Promise<OpenProposals> {
	const dir = organizationDir(appHomeDir, organizationId);
	const { mode, problem, linearLabel } = await loadProposalsConfig(dir);
	if (mode === "fixture") {
		const source = new FixtureProposalSource(dir);
		return {
			mode,
			problem,
			service: new ProposalService(dir, source),
			linearLabel: null,
			rounds: new ResearchRounds(dir, source.accountId),
		};
	}
	const rounds = new ResearchRounds(dir, organizationId);
	if (mode === "read-only" && linearLabel) {
		return { mode, problem, service: null, linearLabel, rounds };
	}
	return {
		mode,
		problem: mode === "off" ? problem : "source-unavailable",
		service: null,
		linearLabel: null,
		rounds,
	};
}
