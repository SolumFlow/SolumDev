import { CLIError } from "@superset/cli-framework";

/** Turns a host without the `voormanBoard` router into an actionable error. */
export async function callVoormanBoard<T>(call: () => Promise<T>): Promise<T> {
	try {
		return await call();
	} catch (error) {
		if (
			error instanceof Error &&
			/No procedure found on path "?voormanBoard\./.test(error.message)
		) {
			throw new CLIError(
				"This host is too old for `paradev voorman`",
				"Update the Paradev desktop app on that host",
			);
		}
		throw error;
	}
}
