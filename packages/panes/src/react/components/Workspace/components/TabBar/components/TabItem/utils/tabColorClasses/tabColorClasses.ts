import type { TabColor } from "../../../../../../../../../types";

interface TabColorClasses {
	/** The swatch in the menu. */
	dot: string;
	/** Background of a tab that is not selected. */
	fill: string;
	/** Background of the selected tab. */
	fillActive: string;
}

/** Full class names, so Tailwind finds them in the source. */
export const TAB_COLOR_CLASSES: Record<TabColor, TabColorClasses> = {
	red: {
		dot: "bg-red-500",
		fill: "bg-red-500/20 hover:bg-red-500/30",
		fillActive: "bg-red-500/35",
	},
	orange: {
		dot: "bg-orange-500",
		fill: "bg-orange-500/20 hover:bg-orange-500/30",
		fillActive: "bg-orange-500/35",
	},
	yellow: {
		dot: "bg-yellow-500",
		fill: "bg-yellow-500/20 hover:bg-yellow-500/30",
		fillActive: "bg-yellow-500/35",
	},
	green: {
		dot: "bg-green-500",
		fill: "bg-green-500/20 hover:bg-green-500/30",
		fillActive: "bg-green-500/35",
	},
	teal: {
		dot: "bg-teal-500",
		fill: "bg-teal-500/20 hover:bg-teal-500/30",
		fillActive: "bg-teal-500/35",
	},
	blue: {
		dot: "bg-blue-500",
		fill: "bg-blue-500/20 hover:bg-blue-500/30",
		fillActive: "bg-blue-500/35",
	},
	purple: {
		dot: "bg-purple-500",
		fill: "bg-purple-500/20 hover:bg-purple-500/30",
		fillActive: "bg-purple-500/35",
	},
	pink: {
		dot: "bg-pink-500",
		fill: "bg-pink-500/20 hover:bg-pink-500/30",
		fillActive: "bg-pink-500/35",
	},
};
