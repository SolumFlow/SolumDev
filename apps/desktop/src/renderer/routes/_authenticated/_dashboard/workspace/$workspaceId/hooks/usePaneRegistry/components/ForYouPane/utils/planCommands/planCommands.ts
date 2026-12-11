import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { SessionRow } from "../../../SessionsPane/utils/deriveSessionRows";
import { isVoormanAlive } from "../../../SessionsPane/utils/isVoormanAlive";
import type {
	ActionInput,
	ModelPlan,
	QuestionSetInput,
} from "../buildForYouModel";
import type { PlanStatusKind } from "../planStatus";

export type PlanCommandKind = "look" | "finish" | "clean-up" | "files-done";

/** Where a command goes: the living voorman, else a new session in the plan's workspace. */
export type PlanCommandTarget =
	| {
			kind: "voorman";
			workspaceId: string;
			name: string;
			terminalId: string;
	  }
	| { kind: "new-session"; workspaceId: string; name: string }
	| { kind: "none" };

/** The buttons a plan shows; "files-done" only follows a mark. */
export function availablePlanCommands(
	status: PlanStatusKind,
): Exclude<PlanCommandKind, "files-done">[] {
	if (status === "done") return [];
	if (status === "done-open") return ["look", "finish", "clean-up"];
	return ["look", "finish"];
}

export function planCommandMessage(
	kind: PlanCommandKind,
	plan: { title: string; key: string },
	workspaceName: string | null,
): MessageDescriptor {
	const { title, key } = plan;
	const workspace = workspaceName ?? key;
	switch (kind) {
		case "look":
			return msg({
				message: `Look at plan ${title} (${key}). What is it waiting for? Get it moving, and tell Tim only what he must do himself.`,
			});
		case "finish":
			return msg({
				message: `Finish plan ${title} (${key}): start or resume a session for the open phases, get the checks green and merge the branch into dev.`,
			});
		case "clean-up":
			return msg({
				message: `Plan ${title} (${key}) is done. Check that workspace ${workspace} is in dev and clean, then clean it up with your usual five checks. If one fails, tell Tim why.`,
			});
		case "files-done":
			return msg({
				message: `Tim marked plan ${title} (${key}) as done. Set plan.md and every phase to completed, and close its task.`,
			});
	}
}

export function findLivingVoorman(
	rows: SessionRow[],
	now: number,
): SessionRow | null {
	return (
		rows.find(
			(row) =>
				row.activity &&
				!row.activity.unreadable &&
				row.activity.isVoorman &&
				row.agentTerminalId !== null &&
				isVoormanAlive(row, now),
		) ?? null
	);
}

export function choosePlanCommandTarget(
	model: Pick<ModelPlan<ActionInput, QuestionSetInput>, "plan" | "workspaceId">,
	rows: SessionRow[],
	now: number,
): PlanCommandTarget {
	const voorman = findLivingVoorman(rows, now);
	if (voorman?.agentTerminalId) {
		return {
			kind: "voorman",
			workspaceId: voorman.workspaceId,
			name: voorman.name,
			terminalId: voorman.agentTerminalId,
		};
	}
	const workspaces = model.plan.workspaces ?? [];
	const own =
		workspaces.find((workspace) => workspace.mergedIntoBase !== true) ??
		workspaces[0];
	if (own) {
		return {
			kind: "new-session",
			workspaceId: own.workspaceId,
			name: own.name,
		};
	}
	if (model.workspaceId) {
		const name =
			model.plan.sessions.find(
				(session) => session.workspaceId === model.workspaceId,
			)?.name ??
			rows.find((row) => row.workspaceId === model.workspaceId)?.name ??
			model.workspaceId;
		return { kind: "new-session", workspaceId: model.workspaceId, name };
	}
	return { kind: "none" };
}

/** The words on a command's button or menu item. */
export const PLAN_COMMAND_LABELS: Record<
	Exclude<PlanCommandKind, "files-done">,
	MessageDescriptor
> = {
	look: msg({ message: "Look at it" }),
	finish: msg({ message: "Finish and put on dev" }),
	"clean-up": msg({ message: "Clean up the workspace" }),
};
