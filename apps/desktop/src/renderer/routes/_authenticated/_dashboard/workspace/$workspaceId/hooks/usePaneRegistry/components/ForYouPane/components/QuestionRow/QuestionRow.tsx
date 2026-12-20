import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { Button } from "@superset/ui/button";
import { Input } from "@superset/ui/input";
import { toast } from "@superset/ui/sonner";
import { type KeyboardEvent, type ReactNode, useState } from "react";
import { env } from "renderer/env.renderer";
import {
	isParked,
	type SessionQuestionSet,
} from "renderer/routes/_authenticated/_dashboard/hooks/useSessionQuestions";
import {
	chooseAnswer,
	goTo,
	isComplete,
	isSummary,
	questionCardId,
} from "../../../QuestionCard";
import { WaitingRow } from "../WaitingRow";
import { AnswerOption } from "./components/AnswerOption";
import { QuestionLinks } from "./components/QuestionLinks";
import { useQuestionDraft } from "./hooks/useQuestionDraft";
import { firstSentence } from "./utils/firstSentence";
import { type QuestionLink, questionLinks } from "./utils/questionLinks";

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
	/** Opens what a question is about, such as the page of a mock-up. */
	onOpenLink: (link: QuestionLink) => void;
	/** Withdraws the questions without a word to the session. */
	onDismiss?: () => Promise<void>;
	/** Keeps the answers chosen so far for after a restart. */
	onSaveDraft?: (answers: (string | null)[]) => void;
	/** Puts the questions aside under "Comes later", or back. */
	onPark?: (parked: boolean) => Promise<void>;
}

const TEXT = "m-0 max-w-[76ch] [text-wrap:pretty]";

/** The questions of one session: the text, why it is asked, and each answer with what it leads to. */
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
	onPark,
}: QuestionRowProps) {
	const { t } = useLingui();
	const total = set.questions.length;
	const { state, setState, own, setOwn } = useQuestionDraft(set, onSaveDraft);
	const [parking, setParking] = useState(false);
	const parked = isParked(set);
	const [confirmingDismiss, setConfirmingDismiss] = useState(false);
	const [dismissing, setDismissing] = useState(false);
	const summary = isSummary(state);
	const complete = isComplete(state);
	const question = summary ? null : (set.questions[state.index] ?? null);

	const answer = (label: string) => {
		if (total === 1) {
			onSend([label]);
			return;
		}
		setState((current) => chooseAnswer(current, label));
	};

	const send = () => {
		if (!complete) return;
		onSend(state.answers.filter((value): value is string => value !== null));
	};

	const dismiss = async () => {
		if (!onDismiss || dismissing) return;
		setDismissing(true);
		try {
			await onDismiss();
			toast.success(t({ message: "Questions withdrawn" }));
		} catch (error) {
			toast.error(errorMessage(error));
			setDismissing(false);
			setConfirmingDismiss(false);
		}
	};

	const park = async () => {
		if (!onPark || parking) return;
		setParking(true);
		try {
			await onPark(!parked);
			if (open) onToggle?.();
		} catch (error) {
			toast.error(errorMessage(error));
		} finally {
			setParking(false);
		}
	};

	const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
		if (!open || !question) return;
		if (event.metaKey || event.ctrlKey || event.altKey) return;
		if (
			event.target instanceof HTMLInputElement ||
			event.target instanceof HTMLTextAreaElement
		)
			return;
		if (!/^[1-4]$/.test(event.key)) return;
		const option = question.options[Number(event.key) - 1];
		if (!option) return;
		answer(option.label);
		event.preventDefault();
	};

	const why = question?.why
		? set.askedBy === "voorman"
			? t({ message: `Foreman doubts: ${question.why}` })
			: question.why
		: null;
	const answerCount = question?.options.length ?? 0;
	const answersHint = t({
		message: plural(answerCount, { one: "# answer", other: "# answers" }),
	});
	const title = question
		? question.header || firstSentence(question.question)
		: t({ message: "Ready to send" });

	return (
		<WaitingRow
			id={questionCardId(set.workspaceId)}
			label={t({ message: `Questions from ${sessionName}` })}
			onKeyDown={onKeyDown}
			failed={failed}
			later={parked}
			open={open}
			onToggle={onToggle}
			title={title}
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
							{t({ message: `Question ${state.index + 1} of ${total}` })}
						</span>
					)}
					{question && <span>{answersHint}</span>}
				</>
			}
			meta={meta}
			footAction={
				confirmingDismiss ? (
					<span className="flex flex-wrap items-center gap-2 text-xs">
						<span>
							<Trans>Sure? The session hears nothing of it.</Trans>
						</span>
						<Button
							size="xs"
							variant="outline"
							disabled={dismissing}
							onClick={() => setConfirmingDismiss(false)}
						>
							<Trans>Keep</Trans>
						</Button>
						<Button
							size="xs"
							variant="destructive"
							disabled={dismissing}
							onClick={() => void dismiss()}
						>
							<Trans>Withdraw</Trans>
						</Button>
					</span>
				) : (
					<span className="flex items-center gap-1">
						{onPark && (
							<Button
								size="xs"
								variant="ghost"
								className="text-muted-foreground"
								disabled={parking}
								onClick={() => void park()}
							>
								{parked ? (
									<Trans>Put back on the list</Trans>
								) : (
									<Trans>Answer later</Trans>
								)}
							</Button>
						)}
						{onDismiss && (
							<Button
								size="xs"
								variant="ghost"
								className="text-muted-foreground"
								onClick={() => setConfirmingDismiss(true)}
							>
								<Trans>No longer needed</Trans>
							</Button>
						)}
					</span>
				)
			}
		>
			{question ? (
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
					<fieldset className="m-0 flex max-w-[76ch] min-w-0 flex-col gap-1.5 border-0 p-0">
						<legend className="sr-only">
							<Trans>Answers</Trans>
						</legend>
						{question.options.map((option, index) => (
							<AnswerOption
								key={option.label}
								badge={String(index + 1)}
								label={option.label}
								description={option.description}
								recommended={option.recommended}
								onPick={() => answer(option.label)}
							/>
						))}
						{own === null && (
							<AnswerOption
								quiet
								badge="…"
								label={t({ message: "Something else" })}
								description={t({ message: "Type your own answer." })}
								onPick={() => setOwn("")}
							/>
						)}
					</fieldset>
					{own !== null && (
						<form
							className="flex max-w-[76ch] items-center gap-2"
							onSubmit={(event) => {
								event.preventDefault();
								if (own.trim()) answer(own.trim());
							}}
						>
							<Input
								autoFocus
								value={own}
								onChange={(event) => setOwn(event.target.value)}
								placeholder={t({ message: "Your answer" })}
								aria-label={t({ message: "Own answer" })}
								className="h-8 flex-1 text-xs"
							/>
							<Button type="submit" size="sm" disabled={!own.trim()}>
								<Trans>Send</Trans>
							</Button>
							<Button
								type="button"
								size="sm"
								variant="ghost"
								className="text-muted-foreground"
								onClick={() => setOwn(null)}
							>
								<Trans>Cancel</Trans>
							</Button>
						</form>
					)}
					{state.index > 0 && (
						<div>
							<Button
								size="xs"
								variant="ghost"
								className="text-muted-foreground"
								onClick={() =>
									setState((current) => goTo(current, current.index - 1))
								}
							>
								<Trans>Back</Trans>
							</Button>
						</div>
					)}
				</>
			) : (
				<>
					<ol className="m-0 flex max-w-[76ch] list-none flex-col gap-1 p-0 text-[13px] text-muted-foreground">
						{set.questions.map((item, index) => (
							// biome-ignore lint/suspicious/noArrayIndexKey: headers may repeat and the list never reorders
							<li key={index}>
								{index + 1}. {item.header}:{" "}
								<b className="font-semibold text-foreground">
									{state.answers[index]}
								</b>
							</li>
						))}
					</ol>
					<div className="flex flex-wrap items-center gap-2">
						<Button size="sm" disabled={!complete} onClick={send}>
							<Trans>Send</Trans>
						</Button>
						<Button
							size="sm"
							variant="ghost"
							className="text-muted-foreground"
							onClick={() => setState((current) => goTo(current, 0))}
						>
							<Trans>Change answers</Trans>
						</Button>
					</div>
				</>
			)}
		</WaitingRow>
	);
}
