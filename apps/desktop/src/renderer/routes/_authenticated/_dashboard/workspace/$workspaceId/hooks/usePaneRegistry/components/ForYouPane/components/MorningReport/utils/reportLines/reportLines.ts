import type { SessionReport } from "../../../../hooks/useSessionReports";

/** What a reaction in the answer box is about. */
export interface ReportAbout {
	kind: "plan" | "pr" | "check";
	name: string;
}

/** One line of the night log, whatever section of the report it came from. */
export interface ReportLineModel {
	key: string;
	text: string;
	/** The writer's own short version; null shows the first sentence of `text`. */
	short: string | null;
	detail: string | null;
	link: string | null;
	/** The plan the line is about, which opens from the line. */
	planKey: string | null;
	about: ReportAbout | null;
}

type Sections = SessionReport["sections"];

const plain = (prefix: string, items: Sections["release"]): ReportLineModel[] =>
	items.map((item, index) => ({
		key: `${prefix}-${index}`,
		text: item.text,
		short: item.short ?? null,
		detail: item.detail,
		link: item.link,
		planKey: null,
		about: null,
	}));

/** What the writer noted next to the numbers, in the order it reads: dev, plans, the night, what was cleaned up. */
export function reportLines(sections: Sections): ReportLineModel[] {
	return [
		...plain("release", sections.release),
		...sections.plans.map((plan, index) => {
			const move = plan.from && plan.to ? `${plan.from} → ${plan.to}` : plan.to;
			return {
				key: `plan-${index}`,
				text: [plan.title, move].filter(Boolean).join(": "),
				short: null,
				detail: plan.note,
				link: null,
				planKey: plan.planKey,
				about: { kind: "plan" as const, name: plan.title },
			};
		}),
		...plain("night", sections.night),
		...plain("cleaned", sections.cleanedUp),
	];
}
