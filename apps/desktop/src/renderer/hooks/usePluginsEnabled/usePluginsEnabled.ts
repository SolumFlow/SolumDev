// Upstream shows plugins only to its own staff through a PostHog flag; this build has no PostHog key and shows them to every account.
export function usePluginsEnabled(): boolean {
	return true;
}
