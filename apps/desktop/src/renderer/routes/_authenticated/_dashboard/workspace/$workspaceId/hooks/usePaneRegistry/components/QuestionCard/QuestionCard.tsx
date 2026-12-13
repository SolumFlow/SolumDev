import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { formatCompactRelativeTime } from "@superset/i18n/format";
import { Button } from "@superset/ui/button";
import { toast } from "@superset/ui/sonner";
import { cn } from "@superset/ui/utils";
import { type KeyboardEvent, useState } from "react";
import { LuChevronLeft, LuChevronRight, LuSend, LuX } from "react-icons/lu";
import type { SessionQuestionSet } from "renderer/routes/_authenticated/_dashboard/hooks/useSessionQuestions";
import { StatusIndicator } from "renderer/screens/main/components/StatusIndicator";
import { AnswerSummary } from "./components/AnswerSummary";
import { QuestionOptions } from "./components/QuestionOptions";
import {
	answerAllRecommended,
	chooseAnswer,
	goTo,
	initialCardState,
	isComplete,
	isSummary,
	recommendedLabel,
} from "./utils/questionCardState";

const QUESTION_ENTER_CLASS =
	"transition-[opacity,translate] duration-[260ms] ease-[cubic-bezier(0.23,1,0.32,1)] starting:translate-x-3.5 starting:opacity-0 motion-reduce:transition-none";

export function questionCardId(workspaceId: string): string {
	return `session-questions-${workspaceId}`;
}

/** Sent with the workspace id, so a list that keeps the card out of view can show it. */
export const QUESTION_CARD_FOCUS_EVENT = "session-questions:focus";

/** Scrolls the card of a session into view and moves focus to it, so the keys work at once. */
export function focusQuestionCard(workspaceId: string): boolean {
	window.dispatchEvent(
		new CustomEvent(QUESTION_CARD_FOCUS_EVENT, { detail: workspaceId }),
	);
	const card = document.getElementById(questionCardId(workspaceId));
	if (!card) return false;
	card.scrollIntoView({ block: "nearest" });
	card.focus({ preventScroll: true });
	return true;
}

interface QuestionCardProps {
	set: SessionQuestionSet;
	sessionName: string;
	context: string | null;
	failed: boolean;
	now: number;
	onSend: (answers: string[]) => void;
	/** Withdraws the questions without a word to the session. */
	onDismiss?: () => Promise<void>;
}

export function QuestionCard({
	set,
	sessionName,
	context,
	failed,
	now,
	onSend,
	onDismiss,
}: QuestionCardProps) {
	const { t } = useLingui();
	const [state, setState] = useState(() =>
		initialCardState(set.questions.length),
	);
	const [confirmingDismiss, setConfirmingDismiss] = useState(false);
	const [dismissing, setDismissing] = useState(false);
	const total = set.questions.length;
	const summary = isSummary(state);
	const complete = isComplete(state);
	const question = summary ? null : set.questions[state.index];

	const send = () => {
		if (!complete) return;
		onSend(state.answers.filter((answer): answer is string => answer !== null));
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

	const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
		if (event.target instanceof HTMLInputElement) return;
		if (event.key === "ArrowRight") {
			setState((current) => goTo(current, current.index + 1));
		} else if (event.key === "ArrowLeft") {
			setState((current) => goTo(current, current.index - 1));
		} else if (question && /^[1-4]$/.test(event.key)) {
			const option = question.options[Number(event.key) - 1];
			if (!option) return;
			setState((current) => chooseAnswer(current, option.label));
		} else if (
			question &&
			event.key === "Enter" &&
			!(event.target instanceof HTMLButtonElement)
		) {
			const recommended = recommendedLabel(question);
			if (!recommended) return;
			setState((current) => chooseAnswer(current, recommended));
		} else {
			return;
		}
		event.preventDefault();
	};

	return (
		<article
			id={questionCardId(set.workspaceId)}
			tabIndex={-1}
			aria-label={t({ message: `Questions from ${sessionName}` })}
			onKeyDown={onKeyDown}
			className="flex scroll-mt-4 flex-col overflow-hidden rounded-[10px] border border-amber-500/40 bg-card outline-none focus-within:ring-[3px] focus-within:ring-amber-500/15 focus:ring-[3px] focus:ring-amber-500/30"
		>
			<header className="flex items-center gap-2 bg-amber-500/10 px-3.5 pb-2 pt-2.5">
				<StatusIndicator status={failed ? "failed" : "permission"} />
				<span className="truncate font-semibold">{sessionName}</span>
				{context && (
					<span className="truncate text-[11.5px] text-muted-foreground">
						{context}
					</span>
				)}
				<span className="ml-auto shrink-0 text-[11.5px] text-muted-foreground">
					{formatCompactRelativeTime(set.askedAt, now)}
				</span>
			</header>
			<div className="flex items-center gap-2.5 border-b border-amber-500/40 bg-amber-500/10 px-3.5 pb-2.5">
				<span className="whitespace-nowrap text-[11.5px] font-semibold tabular-nums text-amber-700 dark:text-amber-400">
					{summary
						? t({ message: "Ready to send" })
						: t({ message: `Question ${state.index + 1} of ${total}` })}
				</span>
				<span className="flex flex-1 gap-[3px]">
					{set.questions.map((item, index) => (
						<button
							// biome-ignore lint/suspicious/noArrayIndexKey: headers may repeat and the list never reorders
							key={index}
							type="button"
							onClick={() => setState((current) => goTo(current, index))}
							aria-label={
								state.answers[index] !== null
									? t({
											message: `Question ${index + 1}: ${item.header}, answered`,
										})
									: t({ message: `Question ${index + 1}: ${item.header}` })
							}
							className={cn(
								"h-[5px] flex-1 rounded-[3px] bg-border transition-colors hover:brightness-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
								state.answers[index] !== null && "bg-primary",
								index === state.index && "bg-amber-500",
							)}
						/>
					))}
				</span>
			</div>

			<div
				key={state.index}
				className={cn("px-3.5 pb-3 pt-3.5", QUESTION_ENTER_CLASS)}
			>
				{question ? (
					<>
						<span className="mb-1 inline-block text-[10.5px] font-bold uppercase tracking-wide text-muted-foreground">
							{question.header}
						</span>
						<h3 className="m-0 mb-1 text-sm font-semibold leading-snug [text-wrap:pretty]">
							{question.question}
						</h3>
						{question.why && (
							<p className="m-0 mb-3 max-w-[72ch] text-xs text-muted-foreground [text-wrap:pretty]">
								{set.askedBy === "voorman" && (
									<b className="font-semibold text-foreground">
										<Trans>Foreman doubts:</Trans>{" "}
									</b>
								)}
								{question.why}
							</p>
						)}
						<QuestionOptions
							question={question}
							answer={state.answers[state.index] ?? null}
							onChoose={(answer) =>
								setState((current) => chooseAnswer(current, answer))
							}
						/>
					</>
				) : (
					<AnswerSummary
						questions={set.questions}
						answers={state.answers}
						onEdit={(index) => setState((current) => goTo(current, index))}
					/>
				)}
			</div>

			{confirmingDismiss ? (
				<footer className="flex flex-wrap items-center gap-1.5 border-t border-border bg-muted/30 px-3.5 py-2.5">
					<span className="mr-auto text-[12px] text-foreground">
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
				</footer>
			) : (
				<footer className="flex items-center gap-1.5 border-t border-border bg-muted/30 px-3.5 py-2.5">
					{onDismiss && (
						<Button
							size="xs"
							variant="ghost"
							className="-ml-1.5 text-muted-foreground"
							onClick={() => setConfirmingDismiss(true)}
						>
							<LuX />
							<Trans>No longer needed</Trans>
						</Button>
					)}
					<span className="mr-auto text-[11px] text-muted-foreground/80">
						{summary ? (
							t({
								message: `${total} answers go to the session in one message`,
							})
						) : (
							<Trans>
								1 to {question?.options.length ?? 4} to choose · Enter
								recommended
							</Trans>
						)}
					</span>
					<Button
						size="icon-xs"
						variant="outline"
						aria-label={t({ message: "Previous question" })}
						disabled={state.index === 0}
						onClick={() =>
							setState((current) => goTo(current, current.index - 1))
						}
					>
						<LuChevronLeft />
					</Button>
					{!summary && (
						<Button
							size="icon-xs"
							variant="outline"
							aria-label={t({ message: "Next question" })}
							onClick={() =>
								setState((current) => goTo(current, current.index + 1))
							}
						>
							<LuChevronRight />
						</Button>
					)}
					{!summary && !complete && (
						<Button
							size="xs"
							variant="outline"
							className="border-primary/40 bg-primary/10 text-primary"
							onClick={() =>
								setState((current) =>
									answerAllRecommended(current, set.questions),
								)
							}
						>
							<Trans>Answer all recommended</Trans>
						</Button>
					)}
					{!summary && complete && (
						<Button
							size="xs"
							onClick={() => setState((current) => goTo(current, total))}
						>
							<Trans>Review and send</Trans>
						</Button>
					)}
					{summary && (
						<Button size="xs" disabled={!complete} onClick={send}>
							<LuSend />
							<Trans>Send</Trans>
						</Button>
					)}
				</footer>
			)}
		</article>
	);
}
