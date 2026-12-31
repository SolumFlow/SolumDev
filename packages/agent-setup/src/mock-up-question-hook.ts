import fs from "node:fs";
import path from "node:path";
import { getTemplatePath } from "./config";
import { APP_HOME_DIR_NAME, getHooksDir } from "./paths";
import { writeFileIfChanged } from "./write-file-if-changed";

export const MOCK_UP_QUESTION_SCRIPT_NAME = "mock-up-question.sh";
export const MOCK_UP_QUESTION_SCRIPT_MARKER =
	"# Superset mock-up question hook v1";

export function getMockUpQuestionScriptPath(): string {
	return path.join(getHooksDir(), MOCK_UP_QUESTION_SCRIPT_NAME);
}

export function getMockUpQuestionScriptContent(): string {
	const template = fs.readFileSync(
		getTemplatePath("mock-up-question.template.sh"),
		"utf-8",
	);
	return template
		.replaceAll("{{MARKER}}", MOCK_UP_QUESTION_SCRIPT_MARKER)
		.replaceAll("{{APP_HOME_DIR_NAME}}", APP_HOME_DIR_NAME);
}

export function createMockUpQuestionScript(): void {
	const changed = writeFileIfChanged(
		getMockUpQuestionScriptPath(),
		getMockUpQuestionScriptContent(),
		0o755,
	);
	(changed ? console.log : console.debug)(
		`[agent-setup] ${changed ? "Updated" : "Verified"} mock-up question hook`,
	);
}
