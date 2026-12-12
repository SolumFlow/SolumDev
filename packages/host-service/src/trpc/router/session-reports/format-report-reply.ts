import type { Report, ReportReply } from "./report-schema";

/** The one message the reporting session gets when the user answers its report. */
export function formatReportReply(
	report: Pick<Report, "title" | "sections">,
	reply: Pick<ReportReply, "text" | "undo">,
): string {
	const undone = report.sections.decisions.filter((decision) =>
		reply.undo.includes(decision.id),
	);
	if (undone.length === 0 && !reply.text) {
		return `The user read your report "${report.title}" and is fine with it (via Paradev).`;
	}
	const lines = [
		`The user answered your report "${report.title}" (via Paradev).`,
	];
	if (undone.length > 0) {
		lines.push("Undo these decisions:");
		for (const decision of undone) {
			lines.push(`- ${decision.id}: ${decision.text}`);
		}
	}
	if (reply.text) lines.push(`Message: ${reply.text}`);
	return lines.join("\n");
}
