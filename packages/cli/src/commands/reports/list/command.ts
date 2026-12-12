import { boolean, string, table } from "@superset/cli-framework";
import { command } from "../../../lib/command";
import { resolveHostClient } from "../../../lib/resolve-host-client";
import { callReports } from "../shared";

export default command({
	description:
		"List reports, newest first, or with --answered the ones whose answer never reached the reporting session",
	options: {
		answered: boolean().desc(
			"Answered reports whose answer was not delivered, for the foreman to pick up",
		),
		project: string().desc("Only the reports of this project id"),
		host: string().desc("Host the reports live on (default: this machine)"),
	},
	display: (data) =>
		table(
			(data as Record<string, unknown>[]).map((report) => {
				const reply = report.reply as
					| { text: string; undo: string[] }
					| null
					| undefined;
				return {
					id: report.id,
					key: report.key,
					title: report.title,
					read: report.readAt ? "yes" : "no",
					undo: reply?.undo.join(", ") ?? "",
					answer: reply?.text ?? "",
				};
			}),
			["id", "key", "title", "read", "undo", "answer"],
			["ID", "KEY", "TITLE", "READ", "UNDO", "ANSWER"],
		),
	run: async ({ ctx, options }) => {
		const client = await resolveHostClient(ctx, options);
		const { reports } = await callReports("list", () =>
			client.sessionReports.list.query({
				...(options.answered ? { answered: true } : {}),
				...(options.project ? { projectId: options.project } : {}),
			}),
		);
		return { data: reports };
	},
});
