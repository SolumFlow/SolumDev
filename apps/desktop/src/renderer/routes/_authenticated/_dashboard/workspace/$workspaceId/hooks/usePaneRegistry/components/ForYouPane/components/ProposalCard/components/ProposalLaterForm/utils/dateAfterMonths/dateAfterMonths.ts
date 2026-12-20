/** The date on this computer's calendar as yyyy-mm-dd. */
export function localDate(date: Date): string {
	const month = String(date.getMonth() + 1).padStart(2, "0");
	const day = String(date.getDate()).padStart(2, "0");
	return `${date.getFullYear()}-${month}-${day}`;
}

/** The same day some months on; the last day of a shorter month. */
export function dateAfterMonths(now: number, months: number): string {
	const start = new Date(now);
	const target = new Date(start.getFullYear(), start.getMonth() + months, 1);
	const lastDay = new Date(
		target.getFullYear(),
		target.getMonth() + 1,
		0,
	).getDate();
	target.setDate(Math.min(start.getDate(), lastDay));
	return localDate(target);
}
