import { useEffect, useRef } from "react";
import { useForYouFocusStore } from "renderer/routes/_authenticated/_dashboard/stores/forYouFocusStore";

/** A link to a row that is not in the list by now has gone stale. */
const MAX_AGE_MS = 15_000;

export interface RequestableRow {
	id: string;
	workspaceId: string;
	domId: string;
}

/** Opens the row that a link elsewhere asked for, and moves focus to it. */
export function useRequestedRow(
	rows: ReadonlyArray<RequestableRow>,
	open: (id: string) => void,
): void {
	const request = useForYouFocusStore((state) => state.request);
	const clear = useForYouFocusStore((state) => state.clear);
	const revealing = useRef<string | null>(null);
	useEffect(() => {
		if (!request || Date.now() - request.at > MAX_AGE_MS) return;
		const { target } = request;
		const row = rows.find((candidate) =>
			target.kind === "item"
				? candidate.id === target.id
				: candidate.workspaceId === target.workspaceId,
		);
		if (!row) return;
		revealing.current = row.domId;
		clear();
		open(row.id);
	}, [request, rows, open, clear]);
	useEffect(() => {
		if (!revealing.current) return;
		const element = document.getElementById(revealing.current);
		if (!element) return;
		revealing.current = null;
		element.scrollIntoView({ block: "nearest" });
		element.focus({ preventScroll: true });
	});
}
