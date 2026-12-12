import { CLIError, number, string } from "@superset/cli-framework";
import { readPublicEnv } from "@superset/shared/public-env";
import { command } from "../../../lib/command";
import { resolveHostClient } from "../../../lib/resolve-host-client";
import { callProgress } from "../call-progress";

/** `4,8` or `4 8`: the phases a PR serves. */
function parsePhases(value: string): number[] | null {
	const parts = value.split(/[\s,]+/).filter(Boolean);
	const phases = parts.map(Number);
	return phases.length > 0 && phases.every((n) => Number.isInteger(n) && n >= 0)
		? phases
		: null;
}

export default command({
	description:
		"Link a pull request to phases of a plan, such as one PR for phases 4 and 8. A session's `progress report --ref-kind pr` links its own phase",
	options: {
		plan: string().required().desc("Plan folder or title"),
		phases: string().required().desc("Phases the PR serves, e.g. 4,8"),
		pr: number().required().desc("PR number"),
		repo: string().desc("Repository of the PR, as owner/name"),
		workspace: string().desc("A workspace of the project (default: this one)"),
		host: string().desc("Host the workspace lives on (default: this machine)"),
	},
	run: async ({ ctx, options }) => {
		const workspaceId = options.workspace ?? readPublicEnv("WORKSPACE_ID");
		if (!workspaceId) {
			throw new CLIError(
				"No workspace to link in",
				"Run this in a Paradev terminal, or pass --workspace",
			);
		}
		const phases = parsePhases(options.phases);
		if (!phases) {
			throw new CLIError(
				`Not a list of phases: ${options.phases}`,
				"Pass the phase numbers, such as 4,8",
			);
		}
		const client = await resolveHostClient(ctx, options);
		await callProgress("link-pr", () =>
			client.sessionProgress.linkPullRequest.mutate({
				workspaceId,
				plan: options.plan,
				phases,
				number: options.pr,
				...(options.repo ? { repo: options.repo } : {}),
			}),
		);
		return {
			data: { workspaceId, plan: options.plan, phases, pr: options.pr },
			message: `PR #${options.pr} linked to phase ${phases.join(", ")}.`,
		};
	},
});
