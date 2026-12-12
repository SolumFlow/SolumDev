import type { SessionReport } from "../../../../hooks/useSessionReports";

export type ReportOutcome = "passed" | "failed" | "cancelled" | "unknown";

/** One line of a report section, whatever its shape in the report. */
export interface ReportLineModel {
	key: string;
	text: string;
	detail: string | null;
	link: string | null;
	outcome: ReportOutcome | null;
	minutes: number | null;
	/** What the line is about, put in front of a reaction; null when it takes none. */
	about: { kind: "plan" | "pr" | "check"; name: string } | null;
}

type Sections = SessionReport["sections"];

const plain = (prefix: string, items: Sections["release"]): ReportLineModel[] =>
	items.map((item, index) => ({
		key: `${prefix}-${index}`,
		text: item.text,
		detail: item.detail,
		link: item.link,
		outcome: null,
		minutes: null,
		about: null,
	}));

/** Each section of a report as lines in one shape, in the order they show. */
export function reportLines(sections: Sections) {
	return {
		release: plain("release", sections.release),
		plans: sections.plans.map((plan, index) => ({
			key: `plan-${index}`,
			text: plan.title,
			detail:
				[
					plan.from && plan.to ? `${plan.from} → ${plan.to}` : plan.to,
					plan.note,
				]
					.filter(Boolean)
					.join(" · ") || null,
			link: null,
			outcome: null,
			minutes: null,
			about: { kind: "plan" as const, name: plan.title },
		})),
		merged: sections.merged.map((pr) => ({
			key: `pr-${pr.pr}`,
			text: `#${pr.pr} ${pr.title}`,
			detail: pr.branch,
			link: pr.url,
			outcome: null,
			minutes: null,
			about: { kind: "pr" as const, name: `#${pr.pr}` },
		})),
		checks: sections.checks.map((check, index) => ({
			key: `check-${index}`,
			text: [check.name, check.pr ? `#${check.pr}` : check.branch]
				.filter(Boolean)
				.join(" · "),
			detail: check.computer,
			link: check.log,
			outcome: check.outcome,
			minutes: check.minutes,
			about: {
				kind: "check" as const,
				name: [check.name, check.pr ? `#${check.pr}` : check.branch]
					.filter(Boolean)
					.join(" "),
			},
		})),
		night: plain("night", sections.night),
		cleanedUp: plain("cleaned", sections.cleanedUp),
	} satisfies Record<string, ReportLineModel[]>;
}
