import { CLIError } from "@superset/cli-framework";

function validationLines(message: string): string[] | null {
	try {
		const issues: unknown = JSON.parse(message);
		if (!Array.isArray(issues)) return null;
		return issues.map((issue: { path?: unknown[]; message?: string }) => {
			const path = Array.isArray(issue.path) ? issue.path.join(".") : "";
			return path ? `${path}: ${issue.message}` : String(issue.message);
		});
	} catch {
		return null;
	}
}

/**
 * Turns a host without the `sessionQuestions` router, and the host's input
 * validation, into actionable errors.
 */
export async function callQuestions<T>(
	command: string,
	call: () => Promise<T>,
): Promise<T> {
	try {
		return await call();
	} catch (error) {
		if (!(error instanceof Error)) throw error;
		if (/No procedure found on path "?sessionQuestions\./.test(error.message)) {
			throw new CLIError(
				`This host is too old for \`paradev questions ${command}\``,
				"Update the Paradev desktop app on that host",
			);
		}
		const lines = validationLines(error.message);
		if (lines) {
			throw new CLIError(
				"The questions are not valid",
				`${lines.join("\n")}\nUp to 4 questions, each with a header, a question and 2 to 4 options; at most one option per question is recommended.`,
			);
		}
		throw error;
	}
}
