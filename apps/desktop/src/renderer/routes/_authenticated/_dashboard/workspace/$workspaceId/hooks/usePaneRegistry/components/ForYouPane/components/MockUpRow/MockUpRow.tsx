import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import type { ReactNode } from "react";
import { LuExternalLink } from "react-icons/lu";
import { env } from "renderer/env.renderer";
import type { SessionQuestionSet } from "renderer/routes/_authenticated/_dashboard/hooks/useSessionQuestions";
import {
	type QueuedAnswer,
	reachesSession,
} from "renderer/routes/_authenticated/_dashboard/stores/questionAnswersStore";
import { mockUpText } from "renderer/routes/_authenticated/_dashboard/utils/mockUpText";
import { questionCardId } from "../../../QuestionCard";
import { agoText } from "../../utils/agoText";
import { canAnswerHere, mockUpState } from "../../utils/mockUpState";
import { type QuestionLink, questionLinks } from "../../utils/questionLinks";
import { AnswerForm, useAnswerForm } from "../AnswerForm";
import { WaitingRow } from "../WaitingRow";
import { WithdrawControl } from "../WithdrawControl";
import { RowMessage } from "./components/RowMessage";

interface MockUpRowProps {
	set: SessionQuestionSet;
	sessionName: string;
	now: number;
	/** An answer given here that did not arrive. */
	undelivered?: QueuedAnswer;
	/** Session, plan, phase and time. */
	meta: ReactNode;
	/** The session's tab chip, for the closed row. */
	chip?: ReactNode;
	open: boolean;
	/** Absent in a plan, where the row stays open. */
	onToggle?: () => void;
	onSend: (answers: string[]) => void;
	/** Drops the answer that did not arrive, to choose another. */
	onChooseAgain: () => void;
	onOpenLink: (link: QuestionLink) => void;
	onOpenSession: () => void;
	onWithdraw: () => Promise<void>;
	/** Keeps the answers chosen so far for after a restart. */
	onSaveDraft?: (answers: (string | null)[]) => void;
}

/** A mock-up a session asks about: open it, then answer with one click, here or in the session. */
export function MockUpRow({
	set,
	sessionName,
	now,
	undelivered,
	meta,
	chip,
	open,
	onToggle,
	onSend,
	onChooseAgain,
	onOpenLink,
	onOpenSession,
	onWithdraw,
	onSaveDraft,
}: MockUpRowProps) {
	const { t } = useLingui();
	const form = useAnswerForm(set, onSend, onSaveDraft);
	const { question, index } = form;
	const total = set.questions.length;
	const links = set.questions.flatMap((item) =>
		questionLinks(item, env.NEXT_PUBLIC_WEB_URL),
	);
	const [mockUp, ...otherLinks] = question
		? [...questionLinks(question, env.NEXT_PUBLIC_WEB_URL), ...links].filter(
				(link, at, all) =>
					all.findIndex((other) => other.url === link.url) === at,
			)
		: links;
	const state = mockUpState(set, {
		hasLink: mockUp !== undefined,
		sendFailed: undelivered !== undefined && !reachesSession(undelivered),
	});
	const answerable = canAnswerHere(state);
	const { title, rest } = mockUpText(set.questions[0]?.question ?? "");
	const text = index === 0 || !question ? rest : mockUpText(question.question);
	const paragraph =
		typeof text === "string" ? text : [text.title, text.rest].join(" ").trim();
	const sent = undelivered?.answers.join(" · ");
	const notArrived =
		sent && t({ message: `Your answer “${sent}” did not reach the session.` });
	const sessionFirst = state === "session-only" || state === "no-link";

	return (
		<WaitingRow
			id={questionCardId(set.id)}
			label={t({ message: `Mock-up from ${sessionName}` })}
			onKeyDown={open && answerable ? form.onKeyDown : undefined}
			tone={state === "stopped" ? "failed" : "now"}
			open={open}
			onToggle={onToggle}
			title={title}
			preview={rest}
			chip={chip}
			hint={<span>{agoText(set.askedAt, now)}</span>}
			quickAction={
				mockUp && (
					<Button
						size="xs"
						variant="outline"
						aria-label={t({ message: `Open the mock-up: ${title}` })}
						onClick={() => onOpenLink(mockUp)}
					>
						<LuExternalLink />
						<Trans context="button that opens a mock-up">Open</Trans>
					</Button>
				)
			}
			meta={meta}
			footAction={
				<WithdrawControl
					warning={
						state === "stopped" ? (
							<Trans>Sure? The question goes off the list.</Trans>
						) : (
							<Trans>
								Sure? It goes off the list. The session hears nothing of it and
								its window stays open.
							</Trans>
						)
					}
					onWithdraw={onWithdraw}
				/>
			}
		>
			{state === "stopped" && (
				<RowMessage tone="problem">
					{notArrived}{" "}
					<Trans>
						This session has stopped. Resume it and give your answer there.
					</Trans>
				</RowMessage>
			)}
			{state === "session-only" && (
				<RowMessage tone="warning">
					{notArrived}{" "}
					<Trans>
						You can only answer this question in the session. Its window is
						still open there.
					</Trans>
				</RowMessage>
			)}
			{state === "not-arrived" && (
				<RowMessage
					tone="problem"
					action={
						<span className="flex items-center gap-1.5">
							<Button
								size="xs"
								onClick={() => undelivered && onSend(undelivered.answers)}
							>
								<Trans>Send again</Trans>
							</Button>
							<Button size="xs" variant="ghost" onClick={onChooseAgain}>
								<Trans>Choose again</Trans>
							</Button>
						</span>
					}
				>
					{notArrived}
				</RowMessage>
			)}
			{state === "no-link" && (
				<RowMessage tone="info">
					<Trans>This mock-up has no link.</Trans>
				</RowMessage>
			)}
			{state === "window-closed" && (
				<RowMessage tone="warning">
					<Trans>
						The window in the session is closed. If you answer here, the session
						gets your answer as a message.
					</Trans>
				</RowMessage>
			)}
			{answerable && question && total > 1 && (
				<span className="text-xs font-medium tabular-nums text-muted-foreground">
					{t({ message: `Question ${index + 1} of ${total}` })}
				</span>
			)}
			{paragraph && (
				<p className="m-0 max-w-[76ch] whitespace-pre-line text-[13.5px] leading-relaxed [text-wrap:pretty]">
					{paragraph}
				</p>
			)}
			<div className="flex flex-wrap items-center gap-2">
				{mockUp && (
					<Button
						variant={sessionFirst ? "outline" : "default"}
						title={mockUp.url}
						onClick={() => onOpenLink(mockUp)}
					>
						<LuExternalLink />
						<Trans>Open the mock-up</Trans>
					</Button>
				)}
				{otherLinks.map((link) => (
					<Button
						key={link.url}
						variant="outline"
						title={link.url}
						onClick={() => onOpenLink(link)}
					>
						<LuExternalLink />
						{t({ message: `Open ${link.host}` })}
					</Button>
				))}
				<Button
					variant={sessionFirst ? "default" : "outline"}
					onClick={onOpenSession}
				>
					{state === "stopped" ? (
						<Trans>Open the session</Trans>
					) : state === "session-only" ? (
						<Trans>Answer in the session</Trans>
					) : state === "no-link" ? (
						<Trans>Look in the session</Trans>
					) : (
						<Trans>Go to the session</Trans>
					)}
				</Button>
			</div>
			{answerable && <AnswerForm form={form} />}
		</WaitingRow>
	);
}
