import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "@superset/ui/utils";
import { useState } from "react";
import type { SessionQuestionSet } from "renderer/routes/_authenticated/_dashboard/hooks/useSessionQuestions";

type Question = SessionQuestionSet["questions"][number];

interface QuestionOptionsProps {
	question: Question;
	answer: string | null;
	onChoose: (answer: string) => void;
}

export function QuestionOptions({
	question,
	answer,
	onChoose,
}: QuestionOptionsProps) {
	const { t } = useLingui();
	const isOwnAnswer =
		answer !== null &&
		!question.options.some((option) => option.label === answer);
	const [own, setOwn] = useState(isOwnAnswer ? answer : "");
	const submitOwn = () => {
		if (own.trim()) onChoose(own.trim());
	};
	return (
		<>
			<div
				role="radiogroup"
				aria-label={question.question}
				className="flex flex-col gap-1.5"
			>
				{question.options.map((option, index) => {
					const selected = answer === option.label;
					return (
						// biome-ignore lint/a11y/useSemanticElements: each option holds a label, a description and a badge, which a native radio input cannot lay out
						<button
							key={option.label}
							type="button"
							role="radio"
							aria-checked={selected}
							onClick={() => onChoose(option.label)}
							className={cn(
								"grid grid-cols-[22px_1fr_auto] items-start gap-x-2.5 gap-y-0.5 rounded-lg border border-border bg-background px-2.5 py-2 text-left transition-colors hover:border-foreground/25 hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.99]",
								option.recommended && "border-primary/40",
								selected &&
									"border-primary bg-primary/10 ring-1 ring-inset ring-primary",
							)}
						>
							<kbd
								className={cn(
									"row-span-2 mt-px inline-flex size-5 items-center justify-center rounded-[5px] border border-border font-sans text-[11px] font-semibold text-muted-foreground",
									option.recommended && "border-primary/40 text-primary",
									selected &&
										"border-primary bg-primary text-primary-foreground",
								)}
							>
								{selected ? "✓" : index + 1}
							</kbd>
							<span className="text-[12.5px] font-semibold">
								{option.label}
							</span>
							{option.recommended && (
								<span className="col-start-3 row-span-2 row-start-1 self-center rounded-[5px] border border-primary/40 bg-primary/10 px-1.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wide text-primary">
									<Trans>Recommended</Trans>
								</span>
							)}
							{option.description && (
								<span className="col-start-2 text-[11.5px] text-muted-foreground">
									{option.description}
								</span>
							)}
						</button>
					);
				})}
			</div>
			<div className="mt-2 flex overflow-hidden rounded-lg border border-dashed border-border focus-within:border-solid focus-within:border-ring">
				<input
					value={own}
					onChange={(event) => setOwn(event.target.value)}
					onKeyDown={(event) => {
						event.stopPropagation();
						if (event.key === "Enter") submitOwn();
					}}
					placeholder={t({ message: "Something else? Type your own answer" })}
					aria-label={t({ message: "Own answer" })}
					className="min-w-0 flex-1 bg-transparent px-2.5 py-2 text-[13px] outline-none placeholder:text-muted-foreground/60"
				/>
				<button
					type="button"
					disabled={!own.trim()}
					onClick={submitOwn}
					className="px-3 text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:text-muted-foreground/60 disabled:no-underline"
				>
					<Trans>Use</Trans>
				</button>
			</div>
		</>
	);
}
