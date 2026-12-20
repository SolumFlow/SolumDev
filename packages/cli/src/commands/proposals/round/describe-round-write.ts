import { CLIError } from "@superset/cli-framework";

export type RoundStep = "research" | "report" | "task" | "finish";

const NEXT: Record<RoundStep, string> = {
	research: "Next: do the research and run `round record --research FILE`.",
	report:
		"Next: look for a report with the report key as its name, store it only when there is none, and run `round record --report-id ID`.",
	task: "Next: for each proposal without a task, look for a task that names the report key and the recognition key, make it only when there is none, and run `round record --key KEY --task-id ID`.",
	finish: "Next: run `round finish`.",
};

/** Agents read JSON, which leaves out the message, so the data says it too. */
export function withHint<T extends object>(data: T, message: string) {
	return { data: { ...data, hint: message }, message };
}

export const describeNext = (next: RoundStep) => NEXT[next];

/** A refusal ends the command with an error, so that an unattended session stops. */
export function assertWritten<
	R extends { kind: string; next?: RoundStep; round?: unknown },
>(result: R): asserts result is Extract<R, { kind: "ok" }> {
	if (result.kind === "ok") return;
	if (result.kind === "lost") {
		throw new CLIError(
			"This session no longer holds the round",
			"Another session took it over, or it is finished. Stop, and write nothing more for it.",
		);
	}
	const why =
		result.kind === "already-recorded"
			? `Something else is already recorded for this step: ${JSON.stringify(result.round)}`
			: result.kind === "unknown-proposal"
				? "The round offers no proposal with this recognition key"
				: "An earlier step is missing";
	throw new CLIError(why, result.next ? NEXT[result.next] : undefined);
}
