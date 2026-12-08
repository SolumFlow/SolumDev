import { useLingui } from "@lingui/react/macro";
import { useOpenQuestionCounts } from "renderer/routes/_authenticated/_dashboard/hooks/useSessionQuestions";

interface DashboardSidebarQuestionCountProps {
	workspaceIds: readonly string[];
}

/** Open questions of these workspaces' sessions, as a small amber count. */
export function DashboardSidebarQuestionCount({
	workspaceIds,
}: DashboardSidebarQuestionCountProps) {
	const { t } = useLingui();
	const counts = useOpenQuestionCounts();
	const total = workspaceIds.reduce(
		(sum, id) => sum + (counts.get(id) ?? 0),
		0,
	);
	if (total === 0) return null;
	return (
		<span
			role="img"
			aria-label={t({ message: `${total} open questions` })}
			title={t({ message: `${total} open questions` })}
			className="inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-semibold tabular-nums text-white"
		>
			{total}
		</span>
	);
}
