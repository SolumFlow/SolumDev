import type {
	PlanButtons,
	PlanCommandKind,
} from "../../../../utils/planCommands";

export type RowCommand = Extract<
	PlanCommandKind,
	"continue" | "start" | "queue" | "clean-up"
>;

const ON_THE_ROW: ReadonlySet<string> = new Set<RowCommand>([
	"continue",
	"start",
	"queue",
	"clean-up",
]);

/** The one command that moves a standing plan on gets a button on its row; the rest stays in the menu. */
export function rowCommand(buttons: PlanButtons): RowCommand | null {
	return buttons.primary !== null && ON_THE_ROW.has(buttons.primary)
		? (buttons.primary as RowCommand)
		: null;
}
