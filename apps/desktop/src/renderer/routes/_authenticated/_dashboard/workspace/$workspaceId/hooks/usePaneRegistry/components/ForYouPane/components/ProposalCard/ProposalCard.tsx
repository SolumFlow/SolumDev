import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import {
	type KeyboardEvent,
	type ReactNode,
	useEffect,
	useRef,
	useState,
} from "react";
import type { ListedProposal, ProposalChoice } from "../../hooks/useProposals";
import { ProposalDecisionText } from "../ProposalDecisionText";
import { ToneChip } from "../ToneChip";
import { UndoChoiceButton } from "../UndoChoiceButton";
import { WaitingRow } from "../WaitingRow";
import {
	type DecisionButton,
	decisionButtonId,
	ProposalDecisionBar,
} from "./components/ProposalDecisionBar";
import { ProposalDeclineForm } from "./components/ProposalDeclineForm";
import { ProposalDiscussForm } from "./components/ProposalDiscussForm";
import { ProposalFacts } from "./components/ProposalFacts";
import { ProposalLaterForm } from "./components/ProposalLaterForm";
import { shortEffort } from "./utils/shortEffort";

type FormName = Exclude<DecisionButton, "plan">;

interface ProposalCardProps {
	listed: ListedProposal;
	now: number;
	/** `elsewhere`: the decision is made in the task. `read`: this person may only read. */
	access: "decide" | "read" | "elsewhere";
	open: boolean;
	onToggle: () => void;
	onChoose: (choice: ProposalChoice) => void;
	onUndo: () => void;
	onOpenUrl: (url: string) => void;
}

const QUIET = "m-0 text-[12.5px] text-muted-foreground [text-wrap:pretty]";

export function proposalCardId(proposalId: string): string {
	return `proposal-${proposalId}`;
}

/** One proposal: the problem, the advice with its sources, and the choice the user makes about it. */
export function ProposalCard({
	listed: { proposal, pending, state },
	now,
	access,
	open,
	onToggle,
	onChoose,
	onUndo,
	onOpenUrl,
}: ProposalCardProps) {
	const { t } = useLingui();
	const cardId = proposalCardId(proposal.proposalId);
	const [form, setForm] = useState<FormName | null>(null);
	const focusButton = useRef<DecisionButton | null>(null);
	useEffect(() => {
		const decision = focusButton.current;
		if (!decision || form) return;
		focusButton.current = null;
		document.getElementById(decisionButtonId(cardId, decision))?.focus();
	}, [cardId, form]);

	const { question, taskUrl } = proposal;
	const answer = pending?.answer ?? proposal.answer ?? null;
	const inDiscussion = state === "discuss" || pending?.decision === "discuss";
	const mayAct = access === "decide" && (!pending || pending.mayChange);
	const decisions: DecisionButton[] = inDiscussion
		? ["plan", "later", "decline"]
		: ["plan", "later", "decline", "discuss"];

	const pick = (decision: DecisionButton) => {
		if (decision !== "plan") {
			setForm(decision);
			return;
		}
		if (question && !question.recommended && !answer) {
			setForm("discuss");
			return;
		}
		onChoose({ decision: "plan", ...(answer ? { answer } : {}) });
	};
	const closeForm = (focus: DecisionButton) => {
		focusButton.current = focus;
		setForm(null);
	};

	const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
		if (!open || !mayAct) return;
		if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
		if (event.key === "Escape" && form) {
			event.preventDefault();
			event.stopPropagation();
			closeForm(decisions.includes(form) ? form : "plan");
			return;
		}
		if (
			event.target instanceof HTMLInputElement ||
			event.target instanceof HTMLTextAreaElement ||
			!/^[1-4]$/.test(event.key)
		)
			return;
		const index = Number(event.key) - 1;
		if (form === "discuss") {
			const option = question?.options[index];
			if (!option) return;
			event.preventDefault();
			closeForm("plan");
			onChoose({ decision: "discuss", answer: option.label });
			return;
		}
		const decision = decisions[index];
		if (form || !decision) return;
		event.preventDefault();
		pick(decision);
	};

	const size = shortEffort(proposal.effort);
	const forms: Record<FormName, ReactNode> = {
		later: (
			<ProposalLaterForm
				now={now}
				onChoose={onChoose}
				onCancel={() => closeForm("later")}
			/>
		),
		decline: (
			<ProposalDeclineForm
				onChoose={onChoose}
				onCancel={() => closeForm("decline")}
			/>
		),
		discuss: (
			<ProposalDiscussForm
				question={question}
				onChoose={(choice) => {
					closeForm("plan");
					onChoose(choice);
				}}
				onCancel={() => closeForm("discuss")}
			/>
		),
	};

	return (
		<WaitingRow
			id={cardId}
			tone="info"
			label={t({ message: `Proposal: ${proposal.title}` })}
			title={proposal.title}
			preview={proposal.recommendation}
			hint={
				<>
					{proposal.revision > 1 && (
						<ToneChip tone="info" dot={false}>
							<Trans>New version</Trans>
						</ToneChip>
					)}
					{size && <span>{t({ message: `Size: ${size}` })}</span>}
				</>
			}
			open={open}
			onToggle={onToggle}
			onKeyDown={onKeyDown}
		>
			{proposal.changes && (
				<p className="m-0 max-w-[76ch] rounded-[10px] border border-sky-500/40 bg-sky-500/10 px-3.5 py-2.5 text-[13px] [text-wrap:pretty]">
					<b className="font-semibold">
						{t({ message: `What is new in version ${proposal.revision}.` })}
					</b>{" "}
					{proposal.changes}
				</p>
			)}
			<p className="m-0 max-w-[76ch] text-[13.5px] leading-relaxed [text-wrap:pretty]">
				{proposal.problem}
			</p>
			<ProposalFacts proposal={proposal} onOpenUrl={onOpenUrl} />
			{proposal.technicalChoices && proposal.technicalChoices.length > 0 && (
				<details className="max-w-[76ch] text-[13px]">
					<summary className="w-fit cursor-pointer font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
						<Trans>Technical choices already made</Trans>
					</summary>
					<ul className="m-0 mt-1.5 list-disc pl-5 text-muted-foreground">
						{proposal.technicalChoices.map((choice) => (
							<li key={choice}>{choice}</li>
						))}
					</ul>
				</details>
			)}
			{inDiscussion && (
				<div className="flex flex-wrap items-center gap-2">
					<ToneChip
						tone={pending ? "busy" : "ok"}
						wrap
						className="h-auto min-h-[22px] whitespace-normal"
					>
						<ProposalDecisionText decision="discuss" answer={answer} />
					</ToneChip>
					{pending && <UndoChoiceButton choice={pending} onUndo={onUndo} />}
				</div>
			)}
			{mayAct && question && !answer && form !== "discuss" && (
				<p className={QUIET}>
					{question.recommended ? (
						<Trans>
							The plan starts from:{" "}
							<b className="font-semibold">{question.recommended}</b>. If you
							want it differently, choose Discuss.
						</Trans>
					) : (
						<Trans>The plan needs your answer to one question first.</Trans>
					)}
				</p>
			)}
			{mayAct &&
				(form ? (
					forms[form]
				) : (
					<ProposalDecisionBar
						cardId={cardId}
						decisions={decisions}
						onPick={pick}
					/>
				))}
			{access === "decide" && !mayAct && (
				<p className={QUIET}>
					<Trans>
						Your choice may already have arrived. It is checked once the
						connection is back.
					</Trans>
				</p>
			)}
			{access === "read" && (
				<p className={QUIET}>
					<Trans>
						Others decide on this proposal. You can react in the task.
					</Trans>
				</p>
			)}
			{access === "elsewhere" && (
				<p className={QUIET}>
					<Trans>You decide on this proposal in the task itself.</Trans>
				</p>
			)}
			{access !== "decide" && taskUrl && (
				<Button
					size="sm"
					variant={access === "elsewhere" ? "default" : "outline"}
					className="w-fit"
					onClick={() => onOpenUrl(taskUrl)}
				>
					{new URL(taskUrl).hostname === "linear.app" ? (
						<Trans>Open in Linear</Trans>
					) : (
						<Trans>Open the task</Trans>
					)}
				</Button>
			)}
		</WaitingRow>
	);
}
