import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { Input } from "@superset/ui/input";
import { type ReactNode, useState } from "react";
import { LuCheck, LuExternalLink } from "react-icons/lu";
import type { ForYouAction } from "renderer/routes/_authenticated/_dashboard/hooks/useForYouActions";
import { agoText } from "../../utils/agoText";
import { actionCardId } from "../ActionCard";
import { WaitingRow } from "../WaitingRow";
import { DueBadge } from "./components/DueBadge";

interface ActionRowProps {
	action: ForYouAction;
	now: number;
	/** Where it comes from: tab, plan, phase and time. */
	meta: ReactNode;
	/** The session's tab chip, for the closed row. */
	chip?: ReactNode;
	open: boolean;
	/** Absent in a plan, where the row stays open. */
	onToggle?: () => void;
	busy: boolean;
	/** The command block and the key field. */
	children?: ReactNode;
	onDone: (note: string | undefined) => void;
	onCancel: (note: string | undefined) => void;
	/** Says that what it waited for has happened. */
	onReadyNow: () => void;
	onOpenSource: (url: string) => void;
	/** Goes to the session that asks; absent where there is none to go to. */
	onOpenSession?: () => void;
}

const TEXT = "m-0 max-w-[76ch] [text-wrap:pretty]";

/** Something only the user can do, as a row that opens: why, what it takes, the steps and Done. */
export function ActionRow({
	action,
	now,
	meta,
	chip,
	open,
	onToggle,
	busy,
	children,
	onDone,
	onCancel,
	onReadyNow,
	onOpenSource,
	onOpenSession,
}: ActionRowProps) {
	const { t } = useLingui();
	const [note, setNote] = useState<string | null>(null);
	const source = action.source;
	const later = !action.ready;
	const minutes = action.minutes;
	const sentNote = note?.trim() || undefined;
	const keyMissing = Boolean(action.secret) && !action.secretRef;
	const waitsFor =
		!action.waitsFor || action.waitsFor === "release"
			? t({ message: "Can only be done after the release" })
			: t({ message: `Waits for: ${action.waitsFor}` });
	const task = action.secret
		? t({ message: "paste a key" })
		: action.run
			? t({ message: "run a command" })
			: minutes !== null && minutes !== undefined
				? t({
						message: plural(minutes, {
							one: "about # minute",
							other: "about # minutes",
						}),
					})
				: null;
	return (
		<WaitingRow
			id={actionCardId(action.id)}
			title={action.title}
			preview={action.need ?? action.why}
			chip={chip}
			tone={later ? "later" : "now"}
			badge={action.due && <DueBadge due={action.due} now={now} />}
			open={open}
			onToggle={onToggle}
			hint={<span>{later ? waitsFor : agoText(action.createdAt, now)}</span>}
			meta={
				<>
					{meta}
					{task && <span>· {task}</span>}
				</>
			}
			footAction={
				<Button
					size="xs"
					variant="ghost"
					className="text-muted-foreground"
					disabled={busy}
					onClick={() => onCancel(sentNote)}
				>
					<Trans>No longer needed</Trans>
				</Button>
			}
		>
			{action.why && (
				<p className={`${TEXT} text-[13.5px] leading-relaxed`}>{action.why}</p>
			)}
			{(action.need || action.after) && (
				<dl className="m-0 grid max-w-[76ch] grid-cols-1 gap-x-3 gap-y-0.5 text-[12.5px] @[640px]:grid-cols-[110px_minmax(0,1fr)]">
					{action.need && (
						<>
							<dt className="text-muted-foreground">
								<Trans>What is needed</Trans>
							</dt>
							<dd className="m-0">{action.need}</dd>
						</>
					)}
					{action.after && (
						<>
							<dt className="text-muted-foreground">
								<Trans>After that</Trans>
							</dt>
							<dd className="m-0">{action.after}</dd>
						</>
					)}
				</dl>
			)}
			{action.steps && action.steps.length > 0 && (
				<ol
					className={`${TEXT} flex list-decimal flex-col gap-0.5 pl-5 text-[13px] leading-normal`}
				>
					{action.steps.map((step) => (
						<li key={step}>{step}</li>
					))}
				</ol>
			)}
			{children}
			{later && !action.run && (
				<div className="flex max-w-[76ch] flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-muted-foreground">
					<span>
						<Trans>You need to do nothing until then.</Trans>
					</span>
					<Button
						size="xs"
						variant="ghost"
						disabled={busy}
						onClick={onReadyNow}
					>
						<Trans>It can be done now</Trans>
					</Button>
				</div>
			)}
			{note !== null && (
				<Input
					autoFocus
					value={note}
					onChange={(event) => setNote(event.target.value)}
					placeholder={t({ message: "Note for the session (optional)" })}
					aria-label={t({ message: "Note for the session" })}
					className="h-8 max-w-[76ch] text-xs"
				/>
			)}
			{(!later || source || onOpenSession) && (
				<div className="flex flex-wrap items-center gap-2">
					{!later && (
						<Button
							size="sm"
							variant={keyMissing ? "outline" : "default"}
							disabled={busy}
							onClick={() => onDone(sentNote)}
						>
							<LuCheck />
							<Trans>Done</Trans>
						</Button>
					)}
					{source && (
						<Button
							size="sm"
							variant="outline"
							onClick={() => onOpenSource(source.url)}
						>
							<LuExternalLink />
							{source.label}
						</Button>
					)}
					{!later && (
						<Button
							size="sm"
							variant="ghost"
							className="text-muted-foreground"
							aria-expanded={note !== null}
							onClick={() =>
								setNote((current) => (current === null ? "" : null))
							}
						>
							<Trans>Add a note</Trans>
						</Button>
					)}
					{onOpenSession && (
						<Button
							size="sm"
							variant="ghost"
							className="text-muted-foreground"
							onClick={onOpenSession}
						>
							<Trans>Go to the session</Trans>
						</Button>
					)}
				</div>
			)}
		</WaitingRow>
	);
}
