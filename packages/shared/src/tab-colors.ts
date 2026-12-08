/** Named so each theme picks its own shade; a hex value would look wrong in light or dark. */
export const TAB_COLORS = [
	"red",
	"orange",
	"yellow",
	"green",
	"teal",
	"blue",
	"purple",
	"pink",
] as const;

export type TabColor = (typeof TAB_COLORS)[number];

export function isTabColor(value: unknown): value is TabColor {
	return (TAB_COLORS as readonly unknown[]).includes(value);
}
