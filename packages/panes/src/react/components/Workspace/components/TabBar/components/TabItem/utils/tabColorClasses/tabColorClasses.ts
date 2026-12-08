import type { TabColor } from "../../../../../../../../../types";

interface TabColorClasses {
	/** Solid: the bar on top of the tab and the dot in the menu. */
	solid: string;
	/** Faint wash behind the active tab. */
	tint: string;
}

/** Full class names, so Tailwind finds them in the source. */
export const TAB_COLOR_CLASSES: Record<TabColor, TabColorClasses> = {
	red: { solid: "bg-red-500", tint: "bg-red-500/10" },
	orange: { solid: "bg-orange-500", tint: "bg-orange-500/10" },
	yellow: { solid: "bg-yellow-500", tint: "bg-yellow-500/10" },
	green: { solid: "bg-green-500", tint: "bg-green-500/10" },
	teal: { solid: "bg-teal-500", tint: "bg-teal-500/10" },
	blue: { solid: "bg-blue-500", tint: "bg-blue-500/10" },
	purple: { solid: "bg-purple-500", tint: "bg-purple-500/10" },
	pink: { solid: "bg-pink-500", tint: "bg-pink-500/10" },
};
