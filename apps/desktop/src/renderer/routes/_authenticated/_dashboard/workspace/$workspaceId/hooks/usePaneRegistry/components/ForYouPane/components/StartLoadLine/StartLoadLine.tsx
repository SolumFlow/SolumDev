import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { formatNumber, formatPercent } from "@superset/i18n/format";
import { cn } from "@superset/ui/utils";
import type { StartLoad } from "../../utils/startLoad";

interface StartLoadLineProps {
	load: StartLoad;
	className?: string;
}

/** Under "Start now" and "Continue": working sessions and the Mac's load; orange past the voorman's limit. */
export function StartLoadLine({ load, className }: StartLoadLineProps) {
	const { t } = useLingui();
	const sessions = t({
		message: plural(load.workingSessions, {
			one: "# session working",
			other: "# sessions working",
		}),
	});
	const machine = load.machine
		? t({
				message: `${formatPercent(load.machine.freeMemoryPercent / 100, { maximumFractionDigits: 0 })} memory free, load ${formatNumber(load.machine.loadAverage15m, { maximumFractionDigits: 1 })} on ${formatNumber(load.machine.cpuCoreCount)} cores`,
			})
		: null;
	const text = machine ? `${sessions} · ${machine}` : sessions;
	return (
		<p
			className={cn(
				"m-0 text-[11px]",
				load.overLimit
					? "text-orange-700 dark:text-orange-400"
					: "text-muted-foreground",
				className,
			)}
			title={t({
				message:
					"The voorman starts no session of his own from 5 working sessions, 15% free memory or a load of 1.5 per core. Starting it yourself still works.",
			})}
		>
			{load.overLimit
				? t({ message: `Above the voorman's limit: ${text}` })
				: text}
		</p>
	);
}
