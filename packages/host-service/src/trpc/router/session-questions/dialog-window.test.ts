import { expect, test } from "bun:test";
import { dialogHookOutput, parseDialogWindow } from "./dialog-window";
import { questionsSchema } from "./questions-file";

const windowOf = (question: string, labels: string[], header = "Mock-up") => ({
	tool_name: "AskUserQuestion",
	tool_input: {
		questions: [
			{ question, header, options: labels.map((label) => ({ label })) },
		],
	},
});

test("recognises the header however it is written", () => {
	for (const header of ["Mock-up", "mockup", "MOCK UP", "Mock‑up"])
		expect(
			parseDialogWindow(windowOf("Good?", ["a", "b"], header)),
		).not.toBeNull();
	for (const header of ["Mock-ups", "Colour", ""])
		expect(parseDialogWindow(windowOf("Good?", ["a", "b"], header))).toBeNull();
});

test("blank texts give a record the questions file accepts", () => {
	const window = parseDialogWindow(windowOf("Good?", ["  ", "(Recommended)"]));
	expect(questionsSchema.safeParse(window?.questions).success).toBe(true);
	expect(window?.questions[0]?.options.map(({ label }) => label)).toEqual([
		"1",
		"2",
	]);
	expect(parseDialogWindow(windowOf("  ", ["a", "b"]))).toBeNull();
});

test("keeps the exact question text, which is the key of the answer", () => {
	const text = " Good? \n";
	const input = {
		...windowOf(text, ["Yes", "No"]),
		tool_response: { answers: { [text]: "Yes" } },
	};
	const window = parseDialogWindow(input);
	expect(window?.answers).toEqual(["Yes"]);
	expect(JSON.stringify(window && dialogHookOutput(window, ["No"]))).toContain(
		JSON.stringify({ [text]: "No" }),
	);
});
