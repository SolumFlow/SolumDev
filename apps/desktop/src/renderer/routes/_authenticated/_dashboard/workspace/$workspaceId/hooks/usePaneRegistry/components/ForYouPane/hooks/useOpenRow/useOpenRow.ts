import { useState } from "react";
import { nextOpenRow } from "../../utils/nextOpenRow";

function sameRows(a: ReadonlyArray<string>, b: ReadonlyArray<string>): boolean {
	return a.length === b.length && a.every((id, at) => id === b[at]);
}

/** The one row of a list that stands open, which moves on when that row goes. */
export function useOpenRow(ids: ReadonlyArray<string>) {
	const [list, setList] = useState(() => ({
		ids,
		openId: nextOpenRow([], null, ids),
	}));
	let { openId } = list;
	if (!sameRows(list.ids, ids)) {
		openId = nextOpenRow(list.ids, list.openId, ids);
		setList({ ids, openId });
	}
	return [
		openId,
		(next: string | null) =>
			setList((current) => ({ ...current, openId: next })),
	] as const;
}
