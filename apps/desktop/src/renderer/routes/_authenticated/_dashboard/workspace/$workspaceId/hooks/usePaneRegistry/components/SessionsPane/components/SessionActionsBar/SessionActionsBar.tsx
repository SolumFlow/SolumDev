import { Trans, useLingui } from "@lingui/react/macro";
import { formatElapsed } from "@superset/i18n/format";
import { Button } from "@superset/ui/button";
import { Input } from "@superset/ui/input";
import { useState } from "react";
import {
	LuArchive,
	LuCircleHelp,
	LuPlay,
	LuRefreshCw,
	LuSend,
} from "react-icons/lu";
import type {
	SessionActions,
	SessionMessageTarget,
} from "../../hooks/useSessionActions";
import { voormanAgentSession } from "../../utils/agentSessions";
import { availableSessionActions } from "../../utils/availableSessionActions";
import type { SessionRow } from "../../utils/deriveSessionRows";

interface SessionActionsBarProps {
	row: SessionRow;
	voorman: SessionRow | null;
	now: number;
	actions: SessionActions;
}

export function SessionActionsBar({
	row,
	voorman,
	now,
	actions,
}: SessionActionsBarProps) {
	const { t } = useLingui();
	const [text, setText] = useState("");
	const [sending, setSending] = useState(false);
	const available = availableSessionActions(row, voorman, now);
	const activity =
		row.activity && !row.activity.unreadable ? row.activity : null;

	const send = async (target: SessionMessageTarget | null, message: string) => {
		if (!target || sending) return false;
		setSending(true);
		try {
			return await actions.sendMessage(target, message);
		} finally {
			setSending(false);
		}
	};
	const own = row.agentSessions.length === 1 ? row.agentSessions[0] : null;
	const self: SessionMessageTarget | null = own
		? {
				workspaceId: row.workspaceId,
				name: row.name,
				terminalId: own.terminalId,
				agent: own.agent,
			}
		: null;
	const voormanAgent = voorman ? voormanAgentSession(voorman) : null;

	return (
		<div className="flex flex-col gap-2">
			<div className="flex flex-wrap gap-1.5">
				{available.continue && (
					<Button
						size="xs"
						disabled={sending}
						onClick={() =>
							void send(
								self,
								t({ message: "Go on with the next step of your plan." }),
							)
						}
					>
						<LuPlay />
						<Trans>Go on</Trans>
					</Button>
				)}
				{available.fetchResult && (
					<Button
						size="xs"
						variant="outline"
						disabled={sending}
						onClick={() => {
							if (!available.fetchResult) return;
							const { check, quietSince } = available.fetchResult;
							const quietFor = formatElapsed(quietSince, now);
							void send(
								self,
								t({
									message: `The check ${check.name} has said running for ${quietFor} without word. Fetch its result and write the new state.`,
								}),
							);
						}}
					>
						<LuRefreshCw />
						<Trans>Fetch result</Trans>
					</Button>
				)}
				{available.askVoorman && voorman && (
					<Button
						size="xs"
						variant="outline"
						disabled={sending}
						onClick={() =>
							void send(
								voormanAgent && {
									workspaceId: voorman.workspaceId,
									name: voorman.name,
									terminalId: voormanAgent.terminalId,
									agent: voormanAgent.agent,
								},
								activity?.needs
									? t({
											message: `Look at session ${row.name} on branch ${row.branch}. It says it needs: ${activity.needs}. Can you take care of it?`,
										})
									: t({
											message: `Look at session ${row.name} on branch ${row.branch}. What does it need to go on, and can you take care of it?`,
										}),
							)
						}
					>
						<LuCircleHelp />
						<Trans>Ask the voorman</Trans>
					</Button>
				)}
				{available.cleanUp && (
					<Button
						size="xs"
						variant="outline"
						onClick={() =>
							actions.cleanUp({ workspaceId: row.workspaceId, name: row.name })
						}
					>
						<LuArchive />
						<Trans>Clean up</Trans>
					</Button>
				)}
			</div>
			{available.message && (
				<form
					className="flex max-w-xl gap-1.5"
					onSubmit={(event) => {
						event.preventDefault();
						const message = text.trim();
						if (!message) return;
						void send(self, message).then((sent) => {
							if (sent) setText("");
						});
					}}
				>
					<Input
						value={text}
						onChange={(event) => setText(event.target.value)}
						placeholder={t({ message: `Message to ${row.name}` })}
						aria-label={t({ message: `Message to ${row.name}` })}
						className="h-7 text-xs"
					/>
					<Button
						type="submit"
						size="xs"
						variant="outline"
						disabled={sending || text.trim() === ""}
					>
						<LuSend />
						<Trans>Send</Trans>
					</Button>
				</form>
			)}
		</div>
	);
}
