import { formatRelativeTime } from "@superset/i18n/format";

/** How long ago something came in; the clock of the view ticks slowly, so it never says "in 20 seconds". */
export function agoText(at: number, now: number): string {
	return formatRelativeTime(Math.min(at, now), now);
}
