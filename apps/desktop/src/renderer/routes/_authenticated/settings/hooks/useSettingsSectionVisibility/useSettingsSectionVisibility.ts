import { FEATURE_FLAGS } from "@superset/shared/constants";
import { useFeatureFlagEnabled } from "posthog-js/react";
import { useMemo } from "react";
import { useCloudUsageEnabled } from "renderer/hooks/useCloudUsageEnabled";
import { useIsOrganizationAdmin } from "renderer/hooks/useIsOrganizationAdmin";
import { usePluginsEnabled } from "renderer/hooks/usePluginsEnabled";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { getOfferedSections } from "../../utils/settings-search";
import type { SettingsSectionVisibility } from "../../utils/settingsSections";

const allowedSections = getOfferedSections();

export function useSettingsSectionVisibility(): SettingsSectionVisibility {
	const pluginsEnabled = usePluginsEnabled();
	const isAdmin = useIsOrganizationAdmin() === true;
	const { data: platform } = electronTrpc.window.getPlatform.useQuery();
	const isMac = platform === "darwin";
	const cloudUsageEnabled = useCloudUsageEnabled();
	return useMemo(
		() => ({
			isMac,
			isAdmin,
			pluginsEnabled,
			cloudUsageEnabled,
			allowedSections,
		}),
		[isMac, isAdmin, pluginsEnabled, cloudUsageEnabled],
	);
}
