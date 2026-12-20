import { CLIError } from "@superset/cli-framework";

/** Turns a host without the proposals procedures into an actionable error. */
export async function callProposals<T>(call: () => Promise<T>): Promise<T> {
	try {
		return await call();
	} catch (error) {
		if (
			error instanceof Error &&
			/No procedure found on path "?proposals\./.test(error.message)
		) {
			throw new CLIError(
				"This host is too old for `paradev proposals`",
				"Update the Paradev desktop app on that host",
			);
		}
		throw error;
	}
}
