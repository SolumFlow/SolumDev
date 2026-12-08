import { boolean, CLIError, string } from "@superset/cli-framework";
import {
	TAB_LABEL_EMOJI_MAX_LENGTH,
	TAB_LABEL_TITLE_MAX_LENGTH,
} from "@superset/shared/pane-layout-ops";
import { TAB_COLORS, type TabColor } from "@superset/shared/tab-colors";
import { command } from "../../../lib/command";
import { resolveHostClient } from "../../../lib/resolve-host-client";
import { callPanes, layoutResult } from "../shared";

const NONE = "none";

function graphemeCount(value: string): number {
	return [
		...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(
			value,
		),
	].length;
}

function readEmoji(value: string | undefined): string | null | undefined {
	if (value === undefined) return undefined;
	if (value === NONE) return null;
	const emoji = value.trim();
	if (graphemeCount(emoji) !== 1 || emoji.length > TAB_LABEL_EMOJI_MAX_LENGTH) {
		throw new CLIError(
			`--emoji takes one emoji, not "${value}"`,
			`Pass a single emoji such as 🐛, or "${NONE}" to remove it`,
		);
	}
	return emoji;
}

function readTitle(value: string | undefined): string | null | undefined {
	if (value === undefined) return undefined;
	const title = value.trim();
	if (!title) return null;
	if (title.length > TAB_LABEL_TITLE_MAX_LENGTH) {
		throw new CLIError(
			`--title is ${title.length} characters; the limit is ${TAB_LABEL_TITLE_MAX_LENGTH}`,
			"Name the subject in two to four words",
		);
	}
	return title;
}

/** A desktop app that predates tab labels rejects the op as an unknown type. */
function isUnknownOp(error: unknown): boolean {
	return error instanceof Error && /op\.type/.test(error.message);
}

export default command({
	description:
		"Give the tab of your terminal a name, color and emoji. Names and colors the user chose in the app stay on top",
	options: {
		workspace: string()
			.env("SUPERSET_WORKSPACE_ID")
			.desc("Workspace ID (defaults to the workspace this terminal is in)"),
		host: string().desc("Host the workspace lives on (default: this machine)"),
		terminal: string()
			.env("SUPERSET_TERMINAL_ID")
			.desc("Terminal whose tab to label (defaults to this terminal)"),
		pane: string().desc("Pane whose tab to label, instead of a terminal"),
		title: string().desc(
			`Tab name, up to ${TAB_LABEL_TITLE_MAX_LENGTH} characters; empty removes it`,
		),
		color: string()
			.enum(...TAB_COLORS, NONE)
			.desc(`Tab color: ${TAB_COLORS.join(", ")}, or ${NONE} to remove it`),
		emoji: string().desc(`One emoji, or ${NONE} to remove it`),
		clear: boolean().desc("Remove the name, color and emoji set from here"),
	},
	run: async ({ ctx, options }) => {
		const workspaceId = options.workspace;
		if (!workspaceId) {
			throw new CLIError(
				"No workspace to label a tab in",
				"Run this in a Paradev terminal, or pass --workspace",
			);
		}
		const target = options.pane
			? { paneId: options.pane }
			: options.terminal
				? { terminalId: options.terminal }
				: null;
		if (!target) {
			throw new CLIError(
				"No terminal to label",
				"Run this in a Paradev terminal, or pass --terminal or --pane",
			);
		}
		const values = {
			title: readTitle(options.title ?? undefined),
			color:
				options.color === NONE
					? null
					: ((options.color as TabColor | undefined) ?? undefined),
			emoji: readEmoji(options.emoji ?? undefined),
		};
		if (
			!options.clear &&
			Object.values(values).every((value) => value === undefined)
		) {
			throw new CLIError(
				"Nothing to set",
				"Pass --title, --color, --emoji or --clear",
			);
		}
		const client = await resolveHostClient(ctx, options);
		const result = await callPanes(() =>
			client.panes.label.mutate({
				workspaceId,
				...target,
				...(options.clear ? { clear: true } : values),
			}),
		).catch((error: unknown) => {
			if (isUnknownOp(error)) {
				throw new CLIError(
					"The desktop app on this host cannot label tabs yet",
					"Update the Paradev desktop app on that host",
				);
			}
			throw error;
		});
		return layoutResult(`Labeled tab ${result.tabId}`, result);
	},
});
