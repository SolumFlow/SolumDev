import { Trans } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { LuTriangleAlert } from "react-icons/lu";
import type { CheckQueueWarning } from "../../../../hooks/useCheckQueue";
import { CheckWarningText } from "./components/CheckWarningText";

interface CheckWarningsProps {
	warnings: CheckQueueWarning[];
	onOpenChecks: () => void;
}

function warningKey(warning: CheckQueueWarning): string {
	return warning.kind === "dev-red"
		? "dev-red"
		: `${warning.kind}:${warning.computerId}`;
}

/** What the check computers need from the user: one that is gone, a full disk, a red dev. */
export function CheckWarnings({ warnings, onOpenChecks }: CheckWarningsProps) {
	if (warnings.length === 0) return null;
	return (
		<ul className="flex flex-col gap-1.5">
			{warnings.map((warning) => (
				<li
					key={warningKey(warning)}
					className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-800 dark:text-amber-300"
				>
					<LuTriangleAlert className="size-3.5 shrink-0" />
					<span className="min-w-0 flex-1">
						<CheckWarningText warning={warning} />
					</span>
					<Button
						variant="ghost"
						size="sm"
						className="h-6 px-2 text-xs"
						onClick={onOpenChecks}
					>
						<Trans>Open checks</Trans>
					</Button>
				</li>
			))}
		</ul>
	);
}
