import { Trans, useLingui } from "@lingui/react/macro";
import type { SessionRow } from "../../../../utils/deriveSessionRows";

export function WorktreeCell({
	worktree,
}: {
	worktree: SessionRow["worktree"];
}) {
	const { t } = useLingui();
	if (!worktree) {
		return (
			<span className="text-xs text-muted-foreground/70">
				<Trans>unknown</Trans>
			</span>
		);
	}
	return (
		<span className="flex flex-col gap-px text-xs tabular-nums">
			{worktree.uncommitted > 0 ? (
				<span>{t({ message: `${worktree.uncommitted} changed` })}</span>
			) : (
				<span className="text-muted-foreground/70">
					<Trans>clean</Trans>
				</span>
			)}
			{worktree.unpushed !== null && worktree.unpushed > 0 && (
				<span className="text-sky-700 dark:text-sky-400">
					{t({ message: `${worktree.unpushed} not pushed` })}
				</span>
			)}
			{!worktree.hasUpstream && (
				<span className="text-muted-foreground">
					<Trans>no upstream</Trans>
				</span>
			)}
		</span>
	);
}
