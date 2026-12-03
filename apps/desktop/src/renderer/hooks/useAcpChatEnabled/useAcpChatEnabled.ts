import { useCallback } from "react";

/** This build has no chat interface. The cloud setting is never read, so agents start in a terminal. */
export function useAcpChatEnabled(): boolean {
	return false;
}

export function useAcpChatSettled(): boolean {
	return true;
}

export function useResolveAcpChatEnabled(): () => Promise<boolean> {
	return useCallback(() => Promise.resolve(false), []);
}
