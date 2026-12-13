import { useLingui } from "@lingui/react/macro";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { LuLoaderCircle } from "react-icons/lu";

/** Place in the line as a round number, or a turning circle for the check that runs. */
export function QueuePosition({ position }: { position: number | null }) {
	const { t } = useLingui();
	if (position === null) {
		return (
			<SpinningIcon
				icon={LuLoaderCircle}
				aria-label={t({ message: "running" })}
				className="mx-auto size-[18px] animate-spin text-sky-600 motion-reduce:animate-none dark:text-sky-400"
			/>
		);
	}
	return (
		<span
			role="img"
			aria-label={t({ message: `place ${position} in the queue` })}
			className="flex size-6 items-center justify-center rounded-full bg-muted text-xs font-bold text-muted-foreground tabular-nums"
		>
			{position}
		</span>
	);
}
