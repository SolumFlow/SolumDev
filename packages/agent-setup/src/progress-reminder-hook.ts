import fs from "node:fs";
import path from "node:path";
import { getTemplatePath } from "./config";
import { getHooksDir } from "./paths";
import { writeFileIfChanged } from "./write-file-if-changed";

export const PROGRESS_REMINDER_SCRIPT_NAME = "progress-reminder.sh";
export const PROGRESS_REMINDER_SCRIPT_MARKER =
	"# Superset progress reminder hook v1";

export function getProgressReminderScriptPath(): string {
	return path.join(getHooksDir(), PROGRESS_REMINDER_SCRIPT_NAME);
}

export function getProgressReminderScriptContent(): string {
	const template = fs.readFileSync(
		getTemplatePath("progress-reminder.template.sh"),
		"utf-8",
	);
	return template.replaceAll("{{MARKER}}", PROGRESS_REMINDER_SCRIPT_MARKER);
}

export function createProgressReminderScript(): void {
	const changed = writeFileIfChanged(
		getProgressReminderScriptPath(),
		getProgressReminderScriptContent(),
		0o755,
	);
	(changed ? console.log : console.debug)(
		`[agent-setup] ${changed ? "Updated" : "Verified"} progress reminder hook`,
	);
}
