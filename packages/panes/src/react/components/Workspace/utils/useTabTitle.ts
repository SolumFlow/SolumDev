import { useLingui } from "@lingui/react/macro";
import { useCallback, useMemo, useSyncExternalStore } from "react";
import type { Pane, Tab } from "../../../../types";
import type { PaneRegistry, PaneTitleSource } from "../../../types";
import { pickTabTitlePane, resolveTabTitle } from "./resolveTabTitle";

const noopUnsubscribe = () => {};
const noopSubscribe = () => noopUnsubscribe;
const undefinedSnapshot = () => undefined;

/**
 * Live title from a pane's registry-defined titleSource. Always calls a
 * single useSyncExternalStore so kind changes (active-pane swap, replacePane)
 * don't violate rules of hooks.
 */
function useReactivePaneTitle<TData>(
	pane: Pane<TData> | undefined,
	registry: PaneRegistry<TData>,
): string | undefined {
	const source: PaneTitleSource | undefined = useMemo(
		() => (pane ? registry[pane.kind]?.titleSource?.(pane) : undefined),
		[pane, registry],
	);
	const subscribe = useCallback(
		(callback: () => void) => source?.subscribe(callback) ?? noopUnsubscribe,
		[source],
	);
	const getSnapshot = useCallback(() => source?.getSnapshot(), [source]);
	return useSyncExternalStore(
		source ? subscribe : noopSubscribe,
		source ? getSnapshot : undefinedSnapshot,
	);
}

/** Reactive tab title; precedence is in resolveTabTitle. */
export function useTabTitle<TData>(
	tab: Tab<TData>,
	tabs: Tab<TData>[],
	registry: PaneRegistry<TData>,
): string {
	const { t } = useLingui();
	const titlePane = pickTabTitlePane(tab);
	const liveTitle = useReactivePaneTitle(titlePane, registry)?.trim();
	return resolveTabTitle(
		tab,
		tabs,
		registry,
		(number) => t({ message: `Tab ${number}` }),
		liveTitle,
	);
}
