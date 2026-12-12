/**
 * React Query placeholder that keeps the last answer only while the project
 * stays the same, so a switch never shows the other project's data.
 */
export function keepWithinProject(projectId: string | null) {
	return <T>(
		previous: T | undefined,
		previousQuery: { queryKey: readonly unknown[] } | undefined,
	): T | undefined =>
		previousQuery?.queryKey.includes(projectId) ? previous : undefined;
}
