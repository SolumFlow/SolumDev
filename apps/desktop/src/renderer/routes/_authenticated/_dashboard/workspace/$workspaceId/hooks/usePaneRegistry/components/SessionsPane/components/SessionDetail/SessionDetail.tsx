import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { formatRelativeTime } from "@superset/i18n/format";
import { Button } from "@superset/ui/button";
import { useState } from "react";
import {
	LuFileDiff,
	LuSquareArrowOutUpRight,
	LuSquareTerminal,
} from "react-icons/lu";
import { StatusIndicator as FileStatusIndicator } from "renderer/routes/_authenticated/_dashboard/components/StatusIndicator";
import { useCheckTimeText } from "../../hooks/useCheckTimeText";
import type { SessionActions } from "../../hooks/useSessionActions";
import type { SessionCheck, SessionRow } from "../../utils/deriveSessionRows";
import { type SessionTone, toneTextClass } from "../../utils/sessionTone";
import { PortButton } from "../PortButton";
import { SessionActionsBar } from "../SessionActionsBar";

const CHECK_TONE: Record<SessionCheck["state"], SessionTone> = {
	passed: "ok",
	failed: "bad",
	queued: "info",
	running: "go",
};

interface SessionDetailProps {
	row: SessionRow;
	voorman: SessionRow | null;
	now: number;
	statusReady: boolean;
	actions: SessionActions;
}

function Heading({ children }: { children: React.ReactNode }) {
	return (
		<h4 className="mb-2 text-[11px] font-semibold text-muted-foreground">
			{children}
		</h4>
	);
}

export function SessionDetail({
	row,
	voorman,
	now,
	statusReady,
	actions,
}: SessionDetailProps) {
	const { t } = useLingui();
	const timeText = useCheckTimeText(now);
	const [showFiles, setShowFiles] = useState(false);
	const activity =
		row.activity && !row.activity.unreadable ? row.activity : null;
	const checks = Array.isArray(row.checks) ? row.checks : [];
	const stateLabel: Record<SessionCheck["state"], string> = {
		passed: t({ message: "passed" }),
		failed: t({ message: "failed" }),
		queued: t({ message: "in the queue" }),
		running: t({ message: "running" }),
	};
	const firstPort = row.ports[0];
	const hasStaleCheck = checks.some((check) => check.stale);

	return (
		<section
			aria-label={t({ message: `Details of ${row.name}` })}
			className="grid gap-6 border-t border-border px-2.5 pb-4 pt-3 @2xl:grid-cols-[1.1fr_1fr_1fr] @2xl:pl-[38px]"
		>
			<div className="@2xl:col-span-3">
				<SessionActionsBar
					row={row}
					voorman={voorman}
					now={now}
					actions={actions}
				/>
			</div>
			{activity?.needs && (
				<p className="m-0 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 @2xl:col-span-3 dark:text-amber-300">
					<span className="font-semibold">
						<Trans>Needs from you:</Trans>
					</span>{" "}
					{activity.needs}
				</p>
			)}
			<div className="min-w-0">
				<Heading>
					<Trans>Plan</Trans>
				</Heading>
				{activity ? (
					<dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
						<dt className="text-muted-foreground">
							<Trans>Plan</Trans>
						</dt>
						<dd className="m-0 break-words">{activity.plan ?? "–"}</dd>
						{activity.phase && (
							<>
								<dt className="text-muted-foreground">
									<Trans>Phase</Trans>
								</dt>
								<dd className="m-0">
									{activity.phase.current}
									{activity.phase.total !== null && `/${activity.phase.total}`}
									{activity.phase.name ? ` · ${activity.phase.name}` : ""}
								</dd>
							</>
						)}
						{activity.step && (
							<>
								<dt className="text-muted-foreground">
									<Trans>Step</Trans>
								</dt>
								<dd className="m-0 break-words">{activity.step}</dd>
							</>
						)}
						<dt className="text-muted-foreground">
							<Trans>Reported</Trans>
						</dt>
						<dd className="m-0">
							{formatRelativeTime(Date.parse(activity.updatedAt), now)}
						</dd>
					</dl>
				) : (
					<p className="m-0 text-xs text-muted-foreground">
						{row.activity?.unreadable ? (
							<Trans>The status file of this session is not readable.</Trans>
						) : (
							<Trans>This session has not reported a plan.</Trans>
						)}
					</p>
				)}
			</div>

			<div className="min-w-0">
				<Heading>
					<Trans>Checks</Trans>
				</Heading>
				{row.checks === "unreadable" ? (
					<p className="m-0 text-xs text-muted-foreground">
						<Trans>The checks file is not readable.</Trans>
					</p>
				) : checks.length === 0 ? (
					<p className="m-0 text-xs text-muted-foreground">
						<Trans>No checks have run yet.</Trans>
					</p>
				) : (
					<dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
						{checks.map((check) => (
							<div key={check.name} className="contents">
								<dt className="text-muted-foreground">{check.name}</dt>
								<dd
									className={`m-0 ${toneTextClass(check.stale ? "you" : CHECK_TONE[check.state])}`}
								>
									{check.stale
										? t({ message: "no word" })
										: stateLabel[check.state]}
									{check.state === "queued" && check.position !== undefined
										? ` · ${t({ message: `place ${check.position}` })}`
										: ""}
									{timeText(check) ? ` · ${timeText(check)}` : ""}
									{check.detail ? ` · ${check.detail}` : ""}
								</dd>
							</div>
						))}
					</dl>
				)}
				{hasStaleCheck && (
					<p className="m-0 mt-2 text-xs text-muted-foreground">
						<Trans>
							A check that says running has not reported for hours. The run is
							probably over, but nobody wrote the result. Ask the session to
							fetch the result.
						</Trans>
					</p>
				)}
			</div>

			<div className="min-w-0">
				<Heading>
					<Trans>Worktree</Trans>
				</Heading>
				{!statusReady || !row.worktree ? (
					<p className="m-0 text-xs text-muted-foreground">
						<Trans>Worktree state unknown.</Trans>
					</p>
				) : row.worktree.files.length === 0 ? (
					<p className="m-0 text-xs text-muted-foreground">
						<Trans>No uncommitted changes.</Trans>
					</p>
				) : !showFiles ? (
					<p className="m-0 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
						{[
							t({
								message: plural(row.worktree.uncommitted, {
									one: "# uncommitted file",
									other: "# uncommitted files",
								}),
							}),
							row.worktree.unpushed === null
								? null
								: t({
										message: plural(row.worktree.unpushed, {
											one: "# unpushed commit",
											other: "# unpushed commits",
										}),
									}),
						]
							.filter((part) => part !== null)
							.join(" · ")}
						<button
							type="button"
							onClick={() => setShowFiles(true)}
							className="rounded text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
						>
							<Trans>Show files</Trans>
						</button>
					</p>
				) : (
					<ul className="m-0 flex list-none flex-col gap-0.5 p-0 font-mono text-[11.5px] text-muted-foreground">
						{row.worktree.files.map((file) => (
							<li key={file.path} className="flex min-w-0 items-center gap-1.5">
								<FileStatusIndicator status={file.status} />
								<span className="truncate">{file.path}</span>
							</li>
						))}
						{row.worktree.uncommitted > row.worktree.files.length && (
							<li>
								{t({
									message: `and ${row.worktree.uncommitted - row.worktree.files.length} more`,
								})}
							</li>
						)}
					</ul>
				)}
				<div className="mt-3 flex flex-wrap gap-1.5">
					<Button
						size="xs"
						variant="outline"
						onClick={() => actions.openWorkspace(row.workspaceId)}
					>
						<LuSquareArrowOutUpRight />
						<Trans>Workspace</Trans>
					</Button>
					<Button
						size="xs"
						variant="outline"
						onClick={() =>
							actions.openTerminal(row.workspaceId, row.agentTerminalId)
						}
					>
						<LuSquareTerminal />
						<Trans>Terminal</Trans>
					</Button>
					<Button
						size="xs"
						variant="outline"
						onClick={() => actions.openChanges(row.workspaceId)}
					>
						<LuFileDiff />
						<Trans>Changes</Trans>
					</Button>
					{firstPort && (
						<PortButton
							port={firstPort}
							label={`localhost:${firstPort.port}`}
							className="h-7 px-2.5 text-xs"
						/>
					)}
				</div>
			</div>
		</section>
	);
}
