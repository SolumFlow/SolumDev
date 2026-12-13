import { useLingui } from "@lingui/react/macro";
import {
	SessionTabChip,
	type TabLook,
} from "../../../../../SessionsPane/components/SessionTabChip";
import type { CheckQueueLink } from "../../../../hooks/useCheckQueue";
import { CheckOrigin } from "../CheckOrigin";

/** The session of a workspace the queue names, as far as its status file says. */
export interface CheckSession {
	terminalId: string | null;
	plan: string | null;
	phase: { current: number; name?: string | null } | null;
}

export interface CheckContextLookup {
	sessionOf?: (workspaceId: string) => CheckSession | null;
	lookOf: (workspaceId: string, terminalId: string | null) => TabLook | null;
	onOpenPlan?: (plan: string) => void;
}

interface CheckContextProps {
	branch: string | null;
	commit: string | null;
	pr?: number | null;
	link: CheckQueueLink | undefined;
	workspaceName: string | null;
	lookup: CheckContextLookup;
}

/** Whom a check is for: the session's tab, its plan and phase, the PR and the commit. */
export function CheckContext({
	branch,
	commit,
	pr,
	link,
	workspaceName,
	lookup,
}: CheckContextProps) {
	const { t } = useLingui();
	const workspaceId = link?.workspace?.id ?? null;
	const session = workspaceId
		? (lookup.sessionOf?.(workspaceId) ?? null)
		: null;
	const look = workspaceId
		? lookup.lookOf(workspaceId, session?.terminalId ?? null)
		: null;
	const plan = session?.plan ?? null;
	const phase = session?.phase ?? null;
	const planText = plan
		? phase
			? phase.name
				? t({ message: `${plan} · phase ${phase.current} · ${phase.name}` })
				: t({ message: `${plan} · phase ${phase.current}` })
			: plan
		: null;
	const onOpenPlan = lookup.onOpenPlan;
	return (
		<span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px]">
			{workspaceName && (
				<SessionTabChip
					name={workspaceName}
					look={look}
					className="font-medium"
				/>
			)}
			{plan && planText && (
				<button
					type="button"
					disabled={!onOpenPlan}
					onClick={() => onOpenPlan?.(plan)}
					className="max-w-full truncate rounded text-left underline decoration-border underline-offset-4 enabled:hover:decoration-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
				>
					{planText}
				</button>
			)}
			<CheckOrigin branch={plan ? null : branch} link={link} pr={pr} />
			{commit && (
				<span className="font-mono text-[11.5px] text-muted-foreground">
					{commit.slice(0, 7)}
				</span>
			)}
		</span>
	);
}
