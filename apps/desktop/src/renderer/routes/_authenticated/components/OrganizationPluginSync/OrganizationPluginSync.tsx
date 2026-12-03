import { useEffect, useState } from "react";
import { useActiveOrganizationId } from "renderer/hooks/useActiveOrganizationId";
import { usePluginCatalog } from "renderer/hooks/usePluginCatalog";
import { usePluginsEnabled } from "renderer/hooks/usePluginsEnabled";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { managedPluginsKey } from "./utils/managedPluginsKey";
import { retryDelay } from "./utils/retryDelay";

let lastSyncedKey: string | null = null;

export function OrganizationPluginSync() {
	return usePluginsEnabled() ? <SyncOnCatalogChange /> : null;
}

function SyncOnCatalogChange() {
	const { plugins, isLoading, error } = usePluginCatalog();
	const organizationId = useActiveOrganizationId();
	const [failures, setFailures] = useState(0);
	const [attempt, setAttempt] = useState(0);
	const machineUtils = electronTrpc.useUtils();
	const { mutate: sync } = electronTrpc.plugins.sync.useMutation({
		onSettled: () =>
			Promise.all([
				machineUtils.plugins.organizationVersions.invalidate(),
				machineUtils.plugins.installedIcons.invalidate(),
			]),
		onSuccess: () => setFailures(0),
		onError: () => {
			lastSyncedKey = null;
			setFailures((count) => count + 1);
		},
	});
	const key =
		isLoading || error || !organizationId
			? null
			: `${organizationId}:${managedPluginsKey(plugins)}`;

	useEffect(
		() => () => {
			lastSyncedKey = null;
		},
		[],
	);

	useEffect(() => {
		if (failures === 0) return;
		const timer = setTimeout(
			() => setAttempt((count) => count + 1),
			retryDelay(failures),
		);
		return () => clearTimeout(timer);
	}, [failures]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: attempt re-runs the sync after a failure
	useEffect(() => {
		if (key === null || key === lastSyncedKey) return;
		lastSyncedKey = key;
		sync({ organizationId: organizationId ?? undefined });
	}, [key, sync, organizationId, attempt]);

	return null;
}
