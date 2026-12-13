import { useLingui } from "@lingui/react/macro";
import { formatNumber } from "@superset/i18n/format";
import { cn } from "@superset/ui/utils";
import type {
	CheckQueueComputer,
	CheckQueueMetricPoint,
} from "../../../../hooks/useCheckQueue";
import { CpuTrace } from "../CpuTrace";

export const LOW_DISK_FRACTION = 0.1;

const percent = (value: number) =>
	formatNumber(value / 100, { style: "percent", maximumFractionDigits: 0 });
const gigabytes = (bytes: number) =>
	formatNumber(bytes / 1e9, {
		style: "unit",
		unit: "gigabyte",
		maximumFractionDigits: 0,
	});

interface ComputerMeterProps {
	metrics: NonNullable<CheckQueueComputer["metrics"]>;
	history: CheckQueueMetricPoint[];
}

/** Processor, memory and free disk of a computer, as far as it measures them. */
export function ComputerMeter({ metrics, history }: ComputerMeterProps) {
	const { t } = useLingui();
	const lowDisk =
		metrics.diskTotalBytes > 0 &&
		metrics.diskFreeBytes / metrics.diskTotalBytes < LOW_DISK_FRACTION;
	return (
		<span className="ml-auto flex shrink-0 items-center gap-3 text-xs text-muted-foreground tabular-nums">
			<span className="flex items-center gap-1.5">
				{t({ message: "CPU" })}
				<b className="font-semibold text-foreground">
					{percent(metrics.cpuPercent)}
				</b>
				<CpuTrace samples={history} />
			</span>
			<span className="hidden @[640px]:inline">
				{t({ message: "Memory" })}{" "}
				<b className="font-semibold text-foreground">
					{percent(metrics.memoryPercent)}
				</b>
			</span>
			<span
				className={cn(
					"hidden @[640px]:inline",
					lowDisk && "text-amber-700 dark:text-amber-300",
				)}
			>
				{t({ message: "Disk" })}{" "}
				<b
					className={cn(
						"font-semibold",
						lowDisk ? "text-current" : "text-foreground",
					)}
				>
					{t({ message: `${gigabytes(metrics.diskFreeBytes)} free` })}
				</b>
			</span>
		</span>
	);
}
