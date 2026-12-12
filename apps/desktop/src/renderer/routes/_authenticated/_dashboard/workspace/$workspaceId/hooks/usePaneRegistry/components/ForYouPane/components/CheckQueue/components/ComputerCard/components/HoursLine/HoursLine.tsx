import { Trans } from "@lingui/react/macro";
import { formatClockTime } from "@superset/i18n/format";
import type { CheckQueueComputer } from "../../../../../../hooks/useCheckQueue";
import { wallClockToday } from "../../../../utils/hoursInLocalTime";

/** A computer's opening hours in the user's own time. */
export function HoursLine({
	hours,
	now,
}: {
	hours: NonNullable<CheckQueueComputer["hours"]>;
	now: number;
}) {
	const from = wallClockToday(hours.from, hours.timezone, now);
	const until = wallClockToday(hours.until, hours.timezone, now);
	const range =
		from !== null && until !== null
			? `${formatClockTime(from)}–${formatClockTime(until)}`
			: `${hours.from}–${hours.until} (${hours.timezone})`;
	return hours.openNow ? (
		<Trans>only {range} your time</Trans>
	) : (
		<Trans>closed now, opens {range} your time · measured once a minute</Trans>
	);
}
