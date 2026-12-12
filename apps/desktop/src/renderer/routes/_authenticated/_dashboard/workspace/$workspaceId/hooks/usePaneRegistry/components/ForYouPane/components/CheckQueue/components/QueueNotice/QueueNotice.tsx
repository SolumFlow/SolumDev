import type { ReactNode } from "react";

/** A short warning above the queue, in the colour of what waits on the user. */
export function QueueNotice({ children }: { children: ReactNode }) {
	return (
		<output className="block rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
			{children}
		</output>
	);
}
