import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { Input } from "@superset/ui/input";
import { AnswerOption } from "./components/AnswerOption";
import type { AnswerFormState } from "./hooks/useAnswerForm";

/** The answers of the question in view, or after the last one everything that was chosen. */
export function AnswerForm({ form }: { form: AnswerFormState }) {
	const { t } = useLingui();
	const { question, own, setOwn } = form;
	if (!question) {
		return (
			<>
				<ol className="m-0 flex max-w-[76ch] list-none flex-col gap-1 p-0 text-[13px] text-muted-foreground">
					{form.questions.map((item, index) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: headers may repeat and the list never reorders
						<li key={index}>
							{index + 1}. {item.header}:{" "}
							<b className="font-semibold text-foreground">
								{form.answers[index]}
							</b>
						</li>
					))}
				</ol>
				<div className="flex flex-wrap items-center gap-2">
					<Button size="sm" disabled={!form.complete} onClick={form.send}>
						<Trans>Send</Trans>
					</Button>
					<Button
						size="sm"
						variant="ghost"
						className="text-muted-foreground"
						onClick={() => form.show(0)}
					>
						<Trans>Change answers</Trans>
					</Button>
				</div>
			</>
		);
	}
	return (
		<>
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
						onPick={() => form.answer(option.label)}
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
						if (own.trim()) form.answer(own.trim());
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
			{form.index > 0 && (
				<div>
					<Button
						size="xs"
						variant="ghost"
						className="text-muted-foreground"
						onClick={() => form.show(form.index - 1)}
					>
						<Trans>Back</Trans>
					</Button>
				</div>
			)}
		</>
	);
}
