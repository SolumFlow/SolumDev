import { useLingui } from "@lingui/react/macro";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { LuEllipsis } from "react-icons/lu";
import type { PlanCommands } from "../../../../hooks/usePlanCommands";
import {
	availablePlanCommands,
	PLAN_COMMAND_LABELS,
} from "../../../../utils/planCommands";
import type { PlanTableEntry } from "../../types";

interface PlanCommandsMenuProps {
	entry: PlanTableEntry;
	commands: PlanCommands;
}

/** The plan's commands behind "…": to the voorman, or a new session. */
export function PlanCommandsMenu({ entry, commands }: PlanCommandsMenuProps) {
	const { t, i18n } = useLingui();
	const { model, status, marked } = entry;
	const kinds = availablePlanCommands(status.kind);
	const canMark = !marked && status.kind !== "done";
	if (kinds.length === 0 && !canMark && !marked) return null;
	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<button
					type="button"
					aria-label={t({ message: `Commands for ${model.plan.title}` })}
					className="relative z-10 inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
				>
					<LuEllipsis className="size-4" />
				</button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end">
				{kinds.map((kind) => (
					<DropdownMenuItem
						key={kind}
						onSelect={() => void commands.send(kind, model)}
					>
						{i18n._(PLAN_COMMAND_LABELS[kind])}
					</DropdownMenuItem>
				))}
				{kinds.length > 0 && (canMark || marked) && <DropdownMenuSeparator />}
				{canMark && (
					<DropdownMenuItem onSelect={() => void commands.markDone(model)}>
						{t({ message: "Mark as done" })}
					</DropdownMenuItem>
				)}
				{marked && (
					<DropdownMenuItem onSelect={() => void commands.reopen(model)}>
						{t({ message: "Set back to open" })}
					</DropdownMenuItem>
				)}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
