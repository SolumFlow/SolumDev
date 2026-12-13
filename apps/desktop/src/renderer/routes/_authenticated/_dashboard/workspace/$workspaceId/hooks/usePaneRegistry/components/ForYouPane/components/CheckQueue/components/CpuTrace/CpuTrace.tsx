import type { CheckQueueMetricPoint } from "../../../../hooks/useCheckQueue";

const WIDTH = 60;
const HEIGHT = 18;

/** A small line of the processor load over the samples the queue kept. */
export function CpuTrace({ samples }: { samples: CheckQueueMetricPoint[] }) {
	if (samples.length < 2) return null;
	const step = WIDTH / (samples.length - 1);
	const points = samples.map((sample, index) => {
		const load = Math.min(100, Math.max(0, sample.cpuPercent));
		return `${(index * step).toFixed(1)} ${(HEIGHT - 1 - (load / 100) * (HEIGHT - 2)).toFixed(1)}`;
	});
	const line = `M${points.join(" L")}`;
	return (
		<svg
			role="presentation"
			width={WIDTH}
			height={HEIGHT}
			viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
			className="shrink-0 text-sky-600 dark:text-sky-400"
		>
			<path
				d={`${line} L${WIDTH} ${HEIGHT} L0 ${HEIGHT} Z`}
				fill="currentColor"
				fillOpacity={0.14}
			/>
			<path d={line} fill="none" stroke="currentColor" strokeWidth={1.4} />
		</svg>
	);
}
