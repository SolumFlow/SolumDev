import { Trans } from "@lingui/react/macro";
import { LuCheck } from "react-icons/lu";
import type { SessionQuestionSet } from "renderer/routes/_authenticated/_dashboard/hooks/useSessionQuestions";

interface AnswerSummaryProps {
	questions: SessionQuestionSet["questions"];
	answers: ReadonlyArray<string | null>;
	onEdit: (index: number) => void;
}

export function AnswerSummary({
	questions,
	answers,
	onEdit,
}: AnswerSummaryProps) {
	return (
		<>
			<span className="mb-1.5 inline-block text-[10.5px] font-bold uppercase tracking-wide text-muted-foreground">
				<Trans>Your answers</Trans>
			</span>
			<ol className="m-0 flex list-none flex-col gap-1 p-0">
				{questions.map((question, index) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: headers may repeat and the list never reorders
					<li key={index}>
						<button
							type="button"
							onClick={() => onEdit(index)}
							className="grid w-full grid-cols-[22px_1fr_auto] items-center gap-x-2.5 gap-y-px rounded-lg border border-border bg-background px-2.5 py-2 text-left transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
						>
							<span className="row-span-2 inline-flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
								<LuCheck className="size-3" />
							</span>
							<span className="text-[11px] text-muted-foreground">
								{index + 1}. {question.header}
							</span>
							<span className="col-start-2 text-[12.5px] font-semibold">
								{answers[index]}
							</span>
							<span className="col-start-3 row-span-2 row-start-1 text-[11.5px] text-primary">
								<Trans>Change</Trans>
							</span>
						</button>
					</li>
				))}
			</ol>
		</>
	);
}
