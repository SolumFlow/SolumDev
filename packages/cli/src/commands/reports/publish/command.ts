import { readFile } from "node:fs/promises";
import { CLIError, string } from "@superset/cli-framework";
import { readPublicEnv } from "@superset/shared/public-env";
import { command } from "../../../lib/command";
import { readStdin } from "../../../lib/plugins/inputs";
import { resolveHostClient } from "../../../lib/resolve-host-client";
import { callReports } from "../shared";

const EXAMPLE =
	'{"key":"morning-2026-03-10","title":"Morning report 10 March","period":{"from":"2026-03-09T18:00:00Z","until":"2026-03-10T06:00:00Z"},"summary":"Two plans moved on; dev is green.","sections":{"release":[{"text":"dev is green and ready for a release"}],"night":[{"text":"Test night: 14 checks on 2 computers, from 23:10 until 05:40","short":"14 checks ran on 2 computers"}],"checks":[{"name":"e2e","branch":"<branch>","pr":42,"outcome":"failed","minutes":38,"computer":"<computer>","cause":"One test hit its time limit"}],"checkTotals":{"ran":14,"passed":12,"failed":1,"averageMinutes":41},"merged":[{"pr":42,"title":"Export invoices","url":"https://github.com/OWNER/REPO/pull/42"}],"plans":[{"planKey":"<plan folder>","title":"Invoices","from":"in progress 7/10","to":"completed"}],"decisions":[{"id":"d-1","text":"queue: invoices before search (search waits on check 42)","short":"I put the invoice plan first","undo":"Search goes first"}],"cleanedUp":[{"text":"3 workspaces archived"}]}}';

async function readReport(file?: string | null): Promise<unknown> {
	const text = file ? await readFile(file, "utf8") : await readStdin();
	if (!text?.trim()) {
		throw new CLIError(
			"No report given",
			`Pipe the report in as JSON or pass --file. Example:\n${EXAMPLE}`,
		);
	}
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch (error) {
		throw new CLIError(
			"The report is not valid JSON",
			error instanceof Error ? error.message : String(error),
		);
	}
	if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
		throw new CLIError(
			"The report must be one JSON object",
			`Example:\n${EXAMPLE}`,
		);
	}
	return parsed;
}

export default command({
	description:
		"Publish a report for the user. Reads JSON from stdin or --file. A report with the same key replaces the earlier one until the user answered it. The user's answer arrives in the reporting terminal as one new message. Optional, for a report that reads fast: `short` on a line or a decision (a few plain words, shown first), `cause` on a failed check (one plain sentence) and `sections.checkTotals` (how many checks ran, when `checks` lists only some)",
	options: {
		file: string().desc("Read the report JSON from this file instead of stdin"),
		workspace: string().desc(
			"Workspace of the reporting session (default: the calling terminal's)",
		),
		terminal: string().desc(
			"Terminal that receives the answer (default: the calling terminal)",
		),
		createdBy: string()
			.enum("agent", "voorman")
			.desc("Who reports: the agent, or the foreman (default: agent)"),
		host: string().desc("Host the workspace lives on (default: this machine)"),
	},
	run: async ({ ctx, options }) => {
		const workspaceId = options.workspace ?? readPublicEnv("WORKSPACE_ID");
		const terminalId = options.terminal ?? readPublicEnv("TERMINAL_ID");
		if (!workspaceId || !terminalId) {
			throw new CLIError(
				"No session to send the answer to",
				"Run this in a Paradev terminal, or pass --workspace and --terminal",
			);
		}
		const report = await readReport(options.file);
		const client = await resolveHostClient(ctx, options);
		const result = await callReports("publish", () =>
			client.sessionReports.publish.mutate({
				workspaceId,
				terminalId,
				createdBy:
					(options.createdBy as "agent" | "voorman" | null) ?? undefined,
				report: report as never,
			}),
		);
		return {
			data: { ...result, workspaceId, terminalId },
			message: result.replaced
				? `Report ${result.id} is updated in For you.`
				: result.notified
					? `Report ${result.id} is in For you.`
					: `Report ${result.id} is in For you, but no notification was shown.`,
		};
	},
});
