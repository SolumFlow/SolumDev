import { Trans } from "@lingui/react/macro";
import { formatClockTime, formatNumber } from "@superset/i18n/format";
import type { CheckQueueWarning } from "../../../../../../hooks/useCheckQueue";

const gigabytes = (bytes: number) =>
	formatNumber(bytes / 1e9, {
		style: "unit",
		unit: "gigabyte",
		maximumFractionDigits: 0,
	});

/** One warning about the check computers, in a sentence. */
export function CheckWarningText({ warning }: { warning: CheckQueueWarning }) {
	if (warning.kind === "unreachable") {
		const name = warning.name;
		const since = formatClockTime(warning.since);
		return (
			<Trans>
				{name} has not answered since {since}.
			</Trans>
		);
	}
	if (warning.kind === "low-disk") {
		const name = warning.name;
		const free = gigabytes(warning.freeBytes);
		const total = gigabytes(warning.totalBytes);
		return (
			<Trans>
				{name} has only {free} of {total} disk free.
			</Trans>
		);
	}
	const commit = warning.commit?.slice(0, 10) ?? "";
	return commit ? (
		<Trans>dev is red at {commit}.</Trans>
	) : (
		<Trans>dev is red.</Trans>
	);
}
