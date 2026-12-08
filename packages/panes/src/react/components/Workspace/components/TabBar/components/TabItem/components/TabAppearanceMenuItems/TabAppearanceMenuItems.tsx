import { Trans, useLingui } from "@lingui/react/macro";
import { TAB_COLORS } from "@superset/shared/tab-colors";
import {
	ContextMenuCheckboxItem,
	ContextMenuItem,
	ContextMenuSeparator,
	ContextMenuSub,
	ContextMenuSubContent,
	ContextMenuSubTrigger,
} from "@superset/ui/context-menu";
import { cn } from "@superset/ui/utils";
import { PaletteIcon, SmilePlusIcon, XIcon } from "lucide-react";
import type { TabColor } from "../../../../../../../../../types";
import { TAB_COLOR_CLASSES } from "../../utils/tabColorClasses";

export interface TabAppearanceChange {
	color?: TabColor | null;
	emoji?: string | null;
}

interface TabAppearanceMenuItemsProps {
	/** The user's own values; the agent's are not shown as chosen here. */
	color?: TabColor;
	emoji?: string;
	onChange: (change: TabAppearanceChange) => void;
	/** Absent when the host has no emoji picker. */
	onChooseEmoji?: () => void;
}

export function TabAppearanceMenuItems({
	color,
	emoji,
	onChange,
	onChooseEmoji,
}: TabAppearanceMenuItemsProps) {
	const { t } = useLingui();
	const colorNames: Record<TabColor, string> = {
		red: t({ message: "Red", context: "tab color" }),
		orange: t({ message: "Orange", context: "tab color" }),
		yellow: t({ message: "Yellow", context: "tab color" }),
		green: t({ message: "Green", context: "tab color" }),
		teal: t({ message: "Teal", context: "tab color" }),
		blue: t({ message: "Blue", context: "tab color" }),
		purple: t({ message: "Purple", context: "tab color" }),
		pink: t({ message: "Pink", context: "tab color" }),
	};

	return (
		<>
			<ContextMenuSub>
				<ContextMenuSubTrigger>
					<PaletteIcon className="mr-2 size-4" />
					<Trans>Color</Trans>
				</ContextMenuSubTrigger>
				<ContextMenuSubContent>
					{TAB_COLORS.map((option) => (
						<ContextMenuCheckboxItem
							key={option}
							checked={color === option}
							onSelect={() =>
								onChange({ color: color === option ? null : option })
							}
						>
							<span
								aria-hidden
								className={cn(
									"size-2.5 rounded-full",
									TAB_COLOR_CLASSES[option].solid,
								)}
							/>
							{colorNames[option]}
						</ContextMenuCheckboxItem>
					))}
					{color && (
						<>
							<ContextMenuSeparator />
							<ContextMenuItem onSelect={() => onChange({ color: null })}>
								<Trans>No color</Trans>
							</ContextMenuItem>
						</>
					)}
				</ContextMenuSubContent>
			</ContextMenuSub>
			{onChooseEmoji && (
				<ContextMenuItem onSelect={onChooseEmoji}>
					<SmilePlusIcon className="mr-2 size-4" />
					<Trans>Choose emoji…</Trans>
				</ContextMenuItem>
			)}
			{emoji && (
				<ContextMenuItem onSelect={() => onChange({ emoji: null })}>
					<XIcon className="mr-2 size-4" />
					<Trans>Remove emoji</Trans>
				</ContextMenuItem>
			)}
		</>
	);
}
