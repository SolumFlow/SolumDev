import { Trans, useLingui } from "@lingui/react/macro";
import { formatList } from "@superset/i18n/format";
import { Button } from "@superset/ui/button";
import { LuGitMerge } from "react-icons/lu";

export type MergeStep = "idle" | "confirm" | "busy";

interface ReportActionBarProps {
	merge: { numbers: number[]; step: MergeStep } | null;
	onAskMerge: () => void;
	onConfirmMerge: () => void;
	onCancelMerge: () => void;
}

/** The one thing the report asks for: merge the green PRs, after a confirmation. */
export function ReportActionBar({
	merge,
	onAskMerge,
	onConfirmMerge,
	onCancelMerge,
}: ReportActionBarProps) {
	const { t } = useLingui();
	if (!merge) return null;
	return (
		<div className="flex flex-wrap items-center gap-2 border-t border-border px-4 py-3">
			{merge.step === "idle" ? (
				<Button size="sm" onClick={onAskMerge}>
					<LuGitMerge />
					{t({ message: `Merge the green PRs (${merge.numbers.length})` })}
				</Button>
			) : (
				<span className="flex flex-wrap items-center gap-1.5 text-xs">
					<span>
						{t({
							message: `Merge ${formatList(merge.numbers.map((n) => `#${n}`))} now, in this order?`,
						})}
					</span>
					<Button
						size="xs"
						disabled={merge.step === "busy"}
						onClick={onConfirmMerge}
					>
						<LuGitMerge />
						<Trans>Merge</Trans>
					</Button>
					<Button
						variant="ghost"
						size="xs"
						disabled={merge.step === "busy"}
						onClick={onCancelMerge}
					>
						<Trans>Not now</Trans>
					</Button>
				</span>
			)}
		</div>
	);
}
