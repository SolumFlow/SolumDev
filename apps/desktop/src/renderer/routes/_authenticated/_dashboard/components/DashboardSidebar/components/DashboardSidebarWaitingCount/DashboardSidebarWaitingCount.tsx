import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useWaitingCounts } from "renderer/routes/_authenticated/_dashboard/hooks/useWaitingCounts";

interface DashboardSidebarWaitingCountProps {
	workspaceIds: readonly string[];
}

/** Mock-ups and actions of these workspaces' sessions, as a small amber count. */
export function DashboardSidebarWaitingCount({
	workspaceIds,
}: DashboardSidebarWaitingCountProps) {
	const { t } = useLingui();
	const counts = useWaitingCounts();
	const total = workspaceIds.reduce(
		(sum, id) => sum + (counts.get(id) ?? 0),
		0,
	);
	if (total === 0) return null;
	const label = t({
		message: plural(total, {
			one: "# thing waits on you",
			other: "# things wait on you",
		}),
	});
	return (
		<span
			role="img"
			aria-label={label}
			title={label}
			className="inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-semibold tabular-nums text-white"
		>
			{total}
		</span>
	);
}
