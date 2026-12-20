import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { formatCompactRelativeTime } from "@superset/i18n/format";
import { CountBadge } from "@superset/ui/count-badge";
import { Popover, PopoverContent, PopoverTrigger } from "@superset/ui/popover";
import { useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { LuBell } from "react-icons/lu";
import { STROKE_WIDTH } from "renderer/screens/main/components/WorkspaceSidebar/constants";
import { isActionReady, useForYouActions } from "../../hooks/useForYouActions";
import { isParked, useSessionQuestions } from "../../hooks/useSessionQuestions";
import { navigateToWorkspace } from "../../utils/workspace-navigation";
import { useAccessibleWorkspaces } from "../../workspaces/hooks/useAccessibleWorkspaces";

const MAX_BADGE_COUNT = 9;

interface QuestionsBellProps {
	align?: "start" | "end";
}

/** Open questions and ready actions of every project. Hidden while nothing waits. */
export function QuestionsBell({ align = "start" }: QuestionsBellProps) {
	const { t } = useLingui();
	const navigate = useNavigate();
	const [open, setOpen] = useState(false);
	const questions = useSessionQuestions();
	const sets = useMemo(
		() => questions.sets.filter((set) => !isParked(set)),
		[questions.sets],
	);
	const { actions } = useForYouActions();
	const readyActions = useMemo(() => actions.filter(isActionReady), [actions]);
	const { all } = useAccessibleWorkspaces({ liveState: "cached" });
	const workspaceById = useMemo(
		() => new Map(all.map((workspace) => [workspace.id, workspace])),
		[all],
	);
	const questionCount = sets.reduce(
		(sum, set) => sum + set.questions.length,
		0,
	);
	const total = questionCount + readyActions.length;
	if (total === 0) return null;
	const now = Date.now();

	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger asChild>
				<button
					type="button"
					aria-label={t({ message: `Things for you: ${total}` })}
					className="no-drag flex size-7 items-center justify-center rounded-md text-amber-600 transition-colors hover:bg-fill-hover data-[state=open]:bg-fill-hover dark:text-amber-400"
				>
					<span className="relative flex size-5 items-center justify-center">
						<LuBell className="size-3.5" strokeWidth={STROKE_WIDTH} />
						<CountBadge className="bg-amber-500 text-white ring-sidebar">
							{total > MAX_BADGE_COUNT ? `${MAX_BADGE_COUNT}+` : total}
						</CountBadge>
					</span>
				</button>
			</PopoverTrigger>
			<PopoverContent align={align} sideOffset={6} className="w-80 p-0">
				<div className="border-border border-b px-3 py-2 text-xs font-medium">
					<Trans>
						<Plural
							value={total}
							one="# thing for you"
							other="# things for you"
						/>
					</Trans>
				</div>
				<ul className="m-0 max-h-80 list-none overflow-y-auto p-1">
					{sets.map((set) => {
						const workspace = workspaceById.get(set.workspaceId);
						const count = set.questions.length;
						return (
							<li key={set.id}>
								<button
									type="button"
									onClick={() => {
										setOpen(false);
										void navigateToWorkspace(set.workspaceId, navigate, {
											search: { openSessionsRequestId: crypto.randomUUID() },
										});
									}}
									className="grid w-full grid-cols-[1fr_auto] items-center gap-x-2 rounded-md px-2 py-1.5 text-left hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
								>
									<span className="truncate text-xs font-medium">
										{workspace?.name ?? set.workspaceId}
									</span>
									<span className="text-[11px] text-muted-foreground tabular-nums">
										{formatCompactRelativeTime(set.askedAt, now)}
									</span>
									<span className="truncate text-[11px] text-muted-foreground">
										{workspace?.projectName ?? ""}
										{workspace?.projectName ? " · " : ""}
										<Plural
											value={count}
											one="# question"
											other="# questions"
										/>
									</span>
								</button>
							</li>
						);
					})}
					{readyActions.map((action) => {
						const workspace =
							workspaceById.get(action.workspaceId) ??
							(action.projectId
								? all.find((entry) => entry.projectId === action.projectId)
								: undefined);
						return (
							<li key={action.id}>
								<button
									type="button"
									disabled={!workspace}
									onClick={() => {
										if (!workspace) return;
										setOpen(false);
										void navigateToWorkspace(workspace.id, navigate, {
											search: {
												openForYouRequestId: crypto.randomUUID(),
												...(action.plan ? { forYouPlan: action.plan } : {}),
											},
										});
									}}
									className="grid w-full grid-cols-[1fr_auto] items-center gap-x-2 rounded-md px-2 py-1.5 text-left hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
								>
									<span className="truncate text-xs font-medium">
										{action.title}
									</span>
									<span className="text-[11px] text-muted-foreground tabular-nums">
										{formatCompactRelativeTime(action.createdAt, now)}
									</span>
									<span className="truncate text-[11px] text-muted-foreground">
										{[workspace?.projectName, action.plan]
											.filter(Boolean)
											.join(" · ") || <Trans>Action</Trans>}
									</span>
								</button>
							</li>
						);
					})}
				</ul>
			</PopoverContent>
		</Popover>
	);
}
