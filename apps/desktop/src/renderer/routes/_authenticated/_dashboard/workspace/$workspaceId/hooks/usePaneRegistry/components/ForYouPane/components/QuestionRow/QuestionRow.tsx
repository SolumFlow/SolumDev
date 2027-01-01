import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";
import { env } from "renderer/env.renderer";
import type { SessionQuestionSet } from "renderer/routes/_authenticated/_dashboard/hooks/useSessionQuestions";
import { questionCardId } from "../../../QuestionCard";
import { type QuestionLink, questionLinks } from "../../utils/questionLinks";
import { AnswerForm, useAnswerForm } from "../AnswerForm";
import { WaitingRow } from "../WaitingRow";
import { WithdrawControl } from "../WithdrawControl";
import { QuestionLinks } from "./components/QuestionLinks";
import { firstSentence } from "./utils/firstSentence";

interface QuestionRowProps {
	set: SessionQuestionSet;
	sessionName: string;
	failed: boolean;
	/** Tab, plan, phase and time of the session that asks. */
	meta: ReactNode;
	/** The session's tab chip, for the closed row. */
	chip?: ReactNode;
	open: boolean;
	/** Absent in a plan, where the row stays open. */
	onToggle?: () => void;
	onSend: (answers: string[]) => void;
	/** Opens what a question is about, such as a page. */
	onOpenLink: (link: QuestionLink) => void;
	/** Withdraws the questions without a word to the session. */
	onDismiss?: () => Promise<void>;
	/** Keeps the answers chosen so far for after a restart. */
	onSaveDraft?: (answers: (string | null)[]) => void;
}

const TEXT = "m-0 max-w-[76ch] [text-wrap:pretty]";

/** A question card from before question windows: the text, why it is asked, and each answer with what it leads to. */
export function QuestionRow({
	set,
	sessionName,
	failed,
	meta,
	chip,
	open,
	onToggle,
	onSend,
	onOpenLink,
	onDismiss,
	onSaveDraft,
}: QuestionRowProps) {
	const { t } = useLingui();
	const total = set.questions.length;
	const form = useAnswerForm(set, onSend, onSaveDraft);
	const { question } = form;
	const why = question?.why
		? set.askedBy === "voorman"
			? t({ message: `Foreman doubts: ${question.why}` })
			: question.why
		: null;
	const answersHint = t({
		message: plural(question?.options.length ?? 0, {
			one: "# answer",
			other: "# answers",
		}),
	});

	return (
		<WaitingRow
			id={questionCardId(set.id)}
			label={t({ message: `Questions from ${sessionName}` })}
			onKeyDown={open ? form.onKeyDown : undefined}
			tone={failed ? "failed" : "later"}
			open={open}
			onToggle={onToggle}
			title={
				question
					? question.header || firstSentence(question.question)
					: t({ message: "Ready to send" })
			}
			preview={
				question?.question ??
				set.questions.map((item) => item.header).join(" · ")
			}
			chip={chip}
			hint={
				<>
					{failed && (
						<span className="font-medium text-red-700 dark:text-red-400">
							<Trans>Session failed</Trans>
						</span>
					)}
					{question && total > 1 && (
						<span className="tabular-nums">
							{t({ message: `Question ${form.index + 1} of ${total}` })}
						</span>
					)}
					{question && <span>{answersHint}</span>}
				</>
			}
			meta={meta}
			footAction={
				onDismiss && (
					<WithdrawControl
						warning={<Trans>Sure? The session hears nothing of it.</Trans>}
						onWithdraw={onDismiss}
					/>
				)
			}
		>
			{question && (
				<>
					<p className={`${TEXT} text-[13.5px] leading-relaxed`}>
						{question.question}
					</p>
					{why && (
						<p
							className={`${TEXT} text-[12.5px] leading-normal text-muted-foreground`}
						>
							<span className="mb-0.5 block text-[11px] font-semibold uppercase tracking-wide">
								<Trans>Why this question</Trans>
							</span>
							{why}
						</p>
					)}
					<QuestionLinks
						links={questionLinks(question, env.NEXT_PUBLIC_WEB_URL)}
						onOpen={onOpenLink}
					/>
				</>
			)}
			<AnswerForm form={form} />
		</WaitingRow>
	);
}
