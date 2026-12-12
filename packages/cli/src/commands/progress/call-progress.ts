import { CLIError } from "@superset/cli-framework";

/** Turns a host without the `sessionProgress` router into an actionable error. */
export async function callProgress<T>(
	name: string,
	call: () => Promise<T>,
): Promise<T> {
	try {
		return await call();
	} catch (error) {
		if (
			error instanceof Error &&
			/No procedure found on path "?sessionProgress\./.test(error.message)
		) {
			throw new CLIError(
				`This host is too old for \`paradev progress ${name}\``,
				"Update the Paradev desktop app on that host",
			);
		}
		throw error;
	}
}
