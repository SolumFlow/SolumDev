import { readFile } from "node:fs/promises";
import { CLIError, number, string } from "@superset/cli-framework";
import { command } from "../../../../lib/command";
import { resolveHostClient } from "../../../../lib/resolve-host-client";
import { callProposals } from "../../call-proposals";
import { assertWritten, describeNext, withHint } from "../describe-round-write";

async function readReport(path: string): Promise<unknown> {
	const content = await readFile(path, "utf8");
	try {
		return JSON.parse(content);
	} catch (error) {
		throw new CLIError(
			"The report is not valid JSON",
			error instanceof Error ? error.message : String(error),
		);
	}
}

export default command({
	description:
		"Record one step of the round: the research, the stored report, or the task of one proposal",
	options: {
		claim: string().required().desc("Claim id from `round claim`"),
		research: string().desc(
			"JSON file with the report; the answer says which proposals may be offered",
		),
		reportId: string().desc("Id of the report where it is stored"),
		reportVersion: number().int().min(1).desc("Its version (default: 1)"),
		reportUrl: string().desc("Its https address"),
		key: string().desc("Recognition key of the proposal a task was made for"),
		taskId: string().desc("Id of that task"),
		host: string().desc("Host that keeps the round (default: this machine)"),
	},
	run: async ({ ctx, options }) => {
		const { claim: claimId, research, reportId, key, taskId } = options;
		const steps = [research, reportId, key ?? taskId].filter(Boolean);
		if (steps.length !== 1 || !key !== !taskId) {
			throw new CLIError(
				"Record one step at a time",
				"Pass --research FILE, or --report-id ID, or --key KEY with --task-id ID",
			);
		}
		const report = research ? await readReport(research) : null;
		const client = await resolveHostClient(ctx, options);
		const { rounds } = client.proposals;
		const result = await callProposals(() => {
			if (research) {
				return rounds.recordResearch.mutate({
					claimId,
					report: report as never,
				});
			}
			if (reportId) {
				return rounds.recordReport.mutate({
					claimId,
					id: reportId,
					...(options.reportVersion ? { version: options.reportVersion } : {}),
					...(options.reportUrl ? { url: options.reportUrl } : {}),
				});
			}
			return rounds.recordTask.mutate({
				claimId,
				recognitionKey: key as string,
				taskId: taskId as string,
			});
		});
		assertWritten(result);
		const judged = research ? result.round.research : null;
		return withHint(
			result,
			[
				...(judged?.offered.map(({ title }) => `Offer: ${title}`) ?? []),
				...(judged?.skipped.map(
					({ title, skipped }) => `Leave out (${skipped}): ${title}`,
				) ?? []),
				...(judged && !judged.compared
					? [
							"This host keeps no decisions, so it only compared with its own earlier rounds. Compare with the tasks yourself before you offer these.",
						]
					: []),
				describeNext(result.next),
			].join("\n"),
		);
	},
});
