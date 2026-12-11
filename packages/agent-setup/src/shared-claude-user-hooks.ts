import fs from "node:fs";
import path from "node:path";
import { claudeUserHookEntries } from "./agent-wrappers-claude-codex-opencode";
import { writeFileIfChanged } from "./agent-wrappers-common";
import {
	type ProfileLedger,
	readJsonObject,
	type SurfaceOutcome,
} from "./profile-sharing";

const LEDGER_SURFACE = "settings.json hooks";

interface ShareClaudeUserHooksArgs {
	sourcePath: string;
	targetPath: string;
	ledger: ProfileLedger;
}

/**
 * Shares the user's own hooks from the default account's settings.json into a
 * profile's. Superset's managed entries are left out on both sides: they are
 * written per profile afterwards. The ledger keeps what was shared last, so a
 * hook added only in the profile stays, and one removed from the default
 * account leaves the profile too.
 */
export function shareClaudeUserHooks({
	sourcePath,
	targetPath,
	ledger,
}: ShareClaudeUserHooksArgs): SurfaceOutcome {
	const target = readJsonObject(targetPath);
	if (target === null && fs.existsSync(targetPath)) return "user-owned";

	const shared = claudeUserHookEntries(readJsonObject(sourcePath)?.hooks);
	const current = claudeUserHookEntries(target?.hooks);
	const sharedBefore = ledger.keys[LEDGER_SURFACE] ?? {};

	const next: Record<string, unknown[]> = {};
	for (const eventName of new Set([
		...Object.keys(shared),
		...Object.keys(current),
	])) {
		const fromDefault = shared[eventName] ?? [];
		const skip = new Set(
			[...parseEntries(sharedBefore[eventName]), ...fromDefault].map((entry) =>
				JSON.stringify(entry),
			),
		);
		const profileOwn = (current[eventName] ?? []).filter(
			(entry) => !skip.has(JSON.stringify(entry)),
		);
		const entries = [...fromDefault, ...profileOwn];
		if (entries.length > 0) next[eventName] = entries;
	}

	ledger.keys[LEDGER_SURFACE] = Object.fromEntries(
		Object.entries(shared).map(([eventName, entries]) => [
			eventName,
			JSON.stringify(entries),
		]),
	);
	if (JSON.stringify(next) === JSON.stringify(current)) return "unchanged";

	const root = target ?? {};
	if (Object.keys(next).length > 0) root.hooks = next;
	else delete root.hooks;
	fs.mkdirSync(path.dirname(targetPath), { recursive: true });
	writeFileIfChanged(targetPath, JSON.stringify(root, null, 2), 0o644);
	return "merged";
}

function parseEntries(serialized: string | undefined): unknown[] {
	if (!serialized) return [];
	try {
		const parsed: unknown = JSON.parse(serialized);
		return Array.isArray(parsed) ? parsed : [];
	} catch {
		return [];
	}
}
