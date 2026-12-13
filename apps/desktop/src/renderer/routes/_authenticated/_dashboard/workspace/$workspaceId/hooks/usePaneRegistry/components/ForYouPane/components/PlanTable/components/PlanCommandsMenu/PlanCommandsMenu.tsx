import { useLingui } from "@lingui/react/macro";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { Fragment } from "react";
import { LuEllipsis } from "react-icons/lu";
import type { PlanCommands } from "../../../../hooks/usePlanCommands";
import {
	availablePlanCommands,
	isPlanCommand,
	PLAN_BUTTON_LABELS,
	type PlanButtonKind,
} from "../../../../utils/planCommands";
import { StartLoadLine } from "../../../StartLoadLine";
import type { PlanTableEntry } from "../../types";

interface PlanCommandsMenuProps {
	entry: PlanTableEntry;
	commands: PlanCommands;
	/** The command that already has a button on the row; the menu leaves it out. */
	onRow?: PlanButtonKind | null;
}

/** The plan's buttons behind "…": commands first, then the user's own marks. */
export function PlanCommandsMenu({
	entry,
	commands,
	onRow = null,
}: PlanCommandsMenuProps) {
	const { t, i18n } = useLingui();
	const { model, status, marked, queued = false } = entry;
	const { primary, others } = availablePlanCommands(status, {
		marked,
		queued,
	});
	const buttons = (primary ? [primary, ...others] : others).filter(
		(kind) => kind !== onRow,
	);
	if (buttons.length === 0) return null;
	const firstMark = buttons.findIndex((kind) => !isPlanCommand(kind));
	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<button
					type="button"
					aria-label={t({ message: `Commands for ${model.plan.title}` })}
					className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
				>
					<LuEllipsis className="size-4" />
				</button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end">
				{buttons.map((kind, index) => (
					<Fragment key={kind}>
						{index === firstMark && index > 0 && <DropdownMenuSeparator />}
						<DropdownMenuItem
							disabled={
								isPlanCommand(kind) &&
								commands.routeFor(kind, entry).kind === "none"
							}
							onSelect={() => void commands.press(kind, entry)}
						>
							{i18n._(PLAN_BUTTON_LABELS[kind])}
						</DropdownMenuItem>
					</Fragment>
				))}
				{buttons.some((kind) => kind === "start" || kind === "continue") && (
					<>
						<DropdownMenuSeparator />
						<DropdownMenuLabel className="max-w-72 font-normal">
							<StartLoadLine load={commands.startLoad} />
						</DropdownMenuLabel>
					</>
				)}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
