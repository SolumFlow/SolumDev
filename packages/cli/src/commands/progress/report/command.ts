import { boolean, CLIError, string } from "@superset/cli-framework";
import { readPublicEnv } from "@superset/shared/public-env";
import { command } from "../../../lib/command";
import { resolveHostClient } from "../../../lib/resolve-host-client";
import { callProgress } from "../call-progress";

const STATES = [
	"working",
	"fixing",
	"waiting-for-check",
	"waiting-for-merge",
	"waiting-for-voorman",
	"waiting-for-you",
	"done",
] as const;
const REF_KINDS = ["pr", "check", "question", "action", "phase"] as const;

/** `6/21` or `6`: the phase, with the total when given. */
function parsePhase(
	value: string,
): { current: number; total: number | null } | null {
	const match = /^(\d+)(?:\/(\d+))?$/.exec(value.trim());
	if (!match?.[1]) return null;
	return {
		current: Number(match[1]),
		total: match[2] ? Number(match[2]) : null,
	};
}

interface OtherSessionOnPhase {
	workspaceName: string;
	terminalId: string;
	step: string | null;
	updatedAt: string;
}

/** Lines that stop a second session from doing a phase that another session already does. */
function othersOnPhaseWarning(result: {
	progress: { plan: string | null; phase: { current: number } | null };
	othersOnPhase?: OtherSessionOnPhase[];
}): string[] {
	const others = result.othersOnPhase ?? [];
	if (others.length === 0) return [];
	const { plan, phase } = result.progress;
	return [
		`WARNING: another session already works on phase ${phase?.current} of plan ${plan}:`,
		...others.map(
			(other) =>
				`- workspace ${other.workspaceName}, terminal ${other.terminalId}, last report ${other.updatedAt}${other.step ? `: ${other.step}` : ""}`,
		),
		"Do not work on this phase as well. Stop, and tell the voorman (or the user, when there is no voorman) before you go on.",
	];
}

export default command({
	description:
		"Report what this terminal's session works on. Only the given fields change; another --plan starts over. An empty value clears a field",
	options: {
		plan: string().desc("Plan folder or title"),
		phase: string().desc("Current phase as n or n/total, e.g. 6/21"),
		phaseName: string().desc("Name of the current phase"),
		state: string()
			.enum(...STATES)
			.desc("What the session does or waits on"),
		refKind: string()
			.enum(...REF_KINDS)
			.desc("What the state is about: a pr, check, question, action or phase"),
		ref: string().desc("Id of that thing: PR number, check id, question id…"),
		repo: string().desc("Repository of a PR, as owner/name"),
		step: string().desc("What the session does now, one line"),
		needs: string().desc(
			"What the session needs from the user; empty clears it",
		),
		role: string().desc("voorman for the foreman; empty clears it"),
		clear: boolean().desc("The session is done: remove its progress"),
		workspace: string().desc("Workspace (default: the calling terminal's)"),
		terminal: string().desc("Terminal (default: the calling terminal)"),
		host: string().desc("Host the workspace lives on (default: this machine)"),
	},
	run: async ({ ctx, options }) => {
		const workspaceId = options.workspace ?? readPublicEnv("WORKSPACE_ID");
		const terminalId = options.terminal ?? readPublicEnv("TERMINAL_ID");
		if (!workspaceId || !terminalId) {
			throw new CLIError(
				"No session to report for",
				"Run this in a Paradev terminal, or pass --workspace and --terminal",
			);
		}
		const client = await resolveHostClient(ctx, options);
		if (options.clear) {
			await callProgress("report", () =>
				client.sessionProgress.clear.mutate({ workspaceId, terminalId }),
			);
			return {
				data: { workspaceId, terminalId, cleared: true },
				message: "Progress cleared.",
			};
		}
		const phase =
			options.phase === undefined || options.phase === null
				? undefined
				: options.phase === ""
					? null
					: parsePhase(options.phase);
		if (phase === null && options.phase) {
			throw new CLIError(
				`Not a phase: ${options.phase}`,
				"Pass the phase as a number, or as n/total such as 6/21",
			);
		}
		if (options.ref && !options.refKind) {
			throw new CLIError(
				"--ref needs --ref-kind",
				"Say what the id is: pr, check, question, action or phase",
			);
		}
		const ref =
			options.ref === ""
				? null
				: options.ref && options.refKind
					? {
							kind: options.refKind as (typeof REF_KINDS)[number],
							id: options.ref,
							repo: options.repo ?? null,
						}
					: undefined;
		const result = await callProgress("report", () =>
			client.sessionProgress.report.mutate({
				workspaceId,
				terminalId,
				...(options.plan != null ? { plan: options.plan } : {}),
				...(phase !== undefined
					? {
							phase: phase && {
								...phase,
								...(options.phaseName != null
									? { name: options.phaseName }
									: {}),
							},
						}
					: {}),
				...(options.state != null
					? { state: options.state as (typeof STATES)[number] }
					: {}),
				...(ref !== undefined ? { ref } : {}),
				...(options.step != null ? { step: options.step } : {}),
				...(options.needs != null ? { needs: options.needs } : {}),
				...(options.role != null ? { role: options.role } : {}),
			}),
		);
		const reported = result.agentKnown
			? "Progress reported."
			: "Progress reported, but no agent runs in this terminal: the app shows it as history.";
		const warning = othersOnPhaseWarning(result);
		return {
			data: {
				workspaceId,
				terminalId,
				...result,
				...(warning.length > 0 ? { warning: warning.join("\n") } : {}),
			},
			message: [reported, ...warning].join("\n"),
		};
	},
});
