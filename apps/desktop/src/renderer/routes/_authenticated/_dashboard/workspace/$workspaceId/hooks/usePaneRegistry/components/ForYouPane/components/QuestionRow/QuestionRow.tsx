import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { Button } from "@superset/ui/button";
import { Input } from "@superset/ui/input";
import { toast } from "@superset/ui/sonner";
import { type KeyboardEvent, type ReactNode, useState } from "react";
import { LuX } from "react-icons/lu";
import type { SessionQuestionSet } from "renderer/routes/_authenticated/_dashboard/hooks/useSessionQuestions";
import {
	chooseAnswer,
	goTo,
	initialCardState,
	isComplete,
	isSummary,
	questionCardId,
} from "../../../QuestionCard";
import { WaitingRow } from "../WaitingRow";

interface QuestionRowProps {
	set: SessionQuestionSet;
	sessionName: string;
	failed: boolean;
	/** Tab, plan, phase and time of the session that asks. */
	meta: ReactNode;
	onSend: (answers: string[]) => void;
	/** Withdraws the questions without a word to the session. */
	onDismiss?: () => Promise<void>;
}

/** The questions of one session as a compact row: a click on an answer sends it. */
export function QuestionRow({
	set,
	sessionName,
	failed,
	meta,
	onSend,
	onDismiss,
}: QuestionRowProps) {
	const { t } = useLingui();
	const total = set.questions.length;
	const [state, setState] = useState(() => initialCardState(total));
	const [own, setOwn] = useState<string | null>(null);
	const [confirmingDismiss, setConfirmingDismiss] = useState(false);
	const [dismissing, setDismissing] = useState(false);
	const summary = isSummary(state);
	const complete = isComplete(state);
	const question = summary ? null : (set.questions[state.index] ?? null);
	const primaryLabel = question
		? (
				question.options.find((option) => option.recommended) ??
				question.options[0]
			)?.label
		: undefined;

	const answer = (label: string) => {
		if (total === 1) {
			onSend([label]);
			return;
		}
		setOwn(null);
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

	const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
		if (event.target instanceof HTMLInputElement || !question) return;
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

	const side = (
		<>
			{question?.options.map((option) => (
				<Button
					key={option.label}
					size="xs"
					variant={option.label === primaryLabel ? "default" : "outline"}
					title={option.description || undefined}
					onClick={() => answer(option.label)}
				>
					{option.label}
				</Button>
			))}
			{question && (
				<Button
					size="xs"
					variant="ghost"
					className="text-muted-foreground"
					aria-expanded={own !== null}
					onClick={() => setOwn((current) => (current === null ? "" : null))}
				>
					<Trans>Something else</Trans>
				</Button>
			)}
			{summary && (
				<>
					<Button size="xs" disabled={!complete} onClick={send}>
						<Trans>Send</Trans>
					</Button>
					<Button
						size="xs"
						variant="ghost"
						className="text-muted-foreground"
						onClick={() => setState((current) => goTo(current, 0))}
					>
						<Trans>Change answers</Trans>
					</Button>
				</>
			)}
			{!summary && state.index > 0 && (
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
			)}
			{onDismiss && (
				<Button
					size="icon-xs"
					variant="ghost"
					className="text-muted-foreground"
					aria-label={t({ message: "No longer needed" })}
					title={t({ message: "No longer needed" })}
					onClick={() => setConfirmingDismiss(true)}
				>
					<LuX />
				</Button>
			)}
		</>
	);

	const below = confirmingDismiss ? (
		<div className="flex flex-wrap items-center gap-2 text-xs">
			<span className="mr-auto">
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
		</div>
	) : summary ? (
		<ol className="m-0 flex list-none flex-col gap-0.5 p-0 text-xs text-muted-foreground">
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
	) : own !== null ? (
		<form
			className="flex max-w-xl items-center gap-2"
			onSubmit={(event) => {
				event.preventDefault();
				if (own.trim()) answer(own.trim());
			}}
		>
			<Input
				value={own}
				onChange={(event) => setOwn(event.target.value)}
				placeholder={t({ message: "Your answer" })}
				aria-label={t({ message: "Own answer" })}
				className="h-7 flex-1 text-xs"
			/>
			<Button type="submit" size="xs" disabled={!own.trim()}>
				<Trans>Send</Trans>
			</Button>
		</form>
	) : undefined;

	return (
		<WaitingRow
			id={questionCardId(set.workspaceId)}
			label={t({ message: `Questions from ${sessionName}` })}
			onKeyDown={onKeyDown}
			failed={failed}
			title={
				summary ? t({ message: "Ready to send" }) : (question?.question ?? "")
			}
			why={why}
			side={side}
			meta={
				<>
					{meta}
					{total > 1 && !summary && (
						<span className="tabular-nums">
							{t({ message: `Question ${state.index + 1} of ${total}` })}
						</span>
					)}
				</>
			}
			below={below}
		/>
	);
}
