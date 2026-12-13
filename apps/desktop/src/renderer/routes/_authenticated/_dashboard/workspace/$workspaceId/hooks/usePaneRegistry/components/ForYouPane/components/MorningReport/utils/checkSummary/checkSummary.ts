import type { SessionReport } from "../../../../hooks/useSessionReports";

type Sections = SessionReport["sections"];
type CheckRow = Sections["checks"][number];

export interface ReportCheckSummary {
	ran: number;
	failed: number;
	passed: number;
	cancelled: number;
	/** Runs the report gives no outcome for. */
	unknown: number;
	averageMinutes: number | null;
	/** The checks behind the runs, the one that ran most first. */
	names: string[];
	/** Whether the writer gave the totals, or the numbers count the rows of the report. */
	counted: "totals" | "rows";
	/** How many runs the report lists one by one. */
	listed: number;
	red: CheckRow[];
}

/** How the checks of a report went, as numbers; null for a report without checks. */
export function checkSummary(sections: Sections): ReportCheckSummary | null {
	const rows = sections.checks;
	const totals = sections.checkTotals ?? null;
	if (rows.length === 0 && !totals) return null;
	const runsPerName = new Map<string, number>();
	for (const row of rows) {
		runsPerName.set(row.name, (runsPerName.get(row.name) ?? 0) + 1);
	}
	const shared = {
		names: [...runsPerName].sort((a, b) => b[1] - a[1]).map(([name]) => name),
		listed: rows.length,
		red: rows.filter((row) => row.outcome === "failed"),
	};
	if (totals) {
		const cancelled = totals.cancelled ?? 0;
		return {
			...shared,
			ran: totals.ran,
			failed: totals.failed,
			passed: totals.passed,
			cancelled,
			unknown: Math.max(
				0,
				totals.ran - totals.failed - totals.passed - cancelled,
			),
			averageMinutes: totals.averageMinutes ?? null,
			counted: "totals",
		};
	}
	const having = (outcome: CheckRow["outcome"]) =>
		rows.filter((row) => row.outcome === outcome).length;
	const timed = rows.flatMap((row) =>
		row.minutes === null ? [] : [row.minutes],
	);
	return {
		...shared,
		ran: rows.length,
		failed: having("failed"),
		passed: having("passed"),
		cancelled: having("cancelled"),
		unknown: having("unknown"),
		averageMinutes:
			timed.length > 0
				? timed.reduce((sum, minutes) => sum + minutes, 0) / timed.length
				: null,
		counted: "rows",
	};
}
