import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { SessionRow } from "../../../SessionsPane/utils/deriveSessionRows";
import { isVoormanAlive } from "../../../SessionsPane/utils/isVoormanAlive";
import type {
	ActionInput,
	ModelPlan,
	QuestionSetInput,
} from "../buildForYouModel";
import type {
	AgentStart,
	PlanRecipient,
	PlanRecipients,
} from "../planRecipients";
import type { PlanStatus } from "../planStatus";

type AnyModelPlan = ModelPlan<ActionInput, QuestionSetInput>;

/** What the app asks someone to do for a plan; "files-done" only follows a mark. */
export type PlanCommandKind =
	| "look"
	| "queue"
	| "start"
	| "continue"
	| "clean-up"
	| "files-done";

/** A button on a plan: a command, or a change of the user's own mark. */
export type PlanButtonKind =
	| Exclude<PlanCommandKind, "files-done">
	| "mark"
	| "reopen"
	| "unqueue";

/** Whether a button sends a command, rather than change the user's own mark. */
export function isPlanCommand(
	button: PlanButtonKind,
): button is Exclude<PlanCommandKind, "files-done"> {
	return button !== "mark" && button !== "reopen" && button !== "unqueue";
}

export interface PlanButtons {
	primary: PlanButtonKind | null;
	others: PlanButtonKind[];
}

/** Why a command has no place to go; the button stays off and says so. */
export type NoRouteReason =
	| "no-session"
	| "several-sessions"
	| "no-workspace"
	| "agents-unknown";

/** Where a command goes. A message only ever goes to one agent start. */
export type PlanRoute =
	| {
			kind: "voorman";
			workspaceId: string;
			name: string;
			terminalId: string;
			agent: AgentStart;
	  }
	| {
			kind: "session";
			workspaceId: string;
			name: string;
			terminalId: string;
			agent: AgentStart;
	  }
	| { kind: "run"; workspaceId: string; name: string }
	| { kind: "create"; name: string; branch: string | null }
	| { kind: "queue-file" }
	| { kind: "none"; reason: NoRouteReason }
	| { kind: "none"; reason: "session-runs"; workspaceName: string };

/** Who can get a command about a plan right now. */
export interface PlanTargets {
	voorman: PlanRecipient | null;
	recipients: PlanRecipients;
	/** Workspaces where an agent runs now, the voorman's own agent left out. */
	busyWorkspaceIds: ReadonlySet<string>;
}

/** The buttons a plan shows in its state; the primary one moves it on. */
export function availablePlanCommands(
	status: Pick<PlanStatus, "kind" | "next">,
	marks: { marked: boolean; queued: boolean },
): PlanButtons {
	const reopen: PlanButtonKind[] = marks.marked ? ["reopen"] : [];
	switch (status.kind) {
		case "later":
			return { primary: "queue", others: ["start"] };
		case "queued":
			return { primary: "start", others: ["unqueue"] };
		case "paused":
		case "stuck":
			return status.next?.kind === "quiet" &&
				status.next.reason === "no-workspace"
				? { primary: "continue", others: ["queue", "mark"] }
				: { primary: "continue", others: ["look", "mark"] };
		case "running":
		case "check":
			return { primary: "look", others: ["mark"] };
		case "you":
			return { primary: null, others: ["look"] };
		case "done-open":
			return { primary: "clean-up", others: reopen };
		case "done":
			return { primary: reopen[0] ?? null, others: [] };
	}
}

/** The first phase that is not done, where a new session starts. */
export function firstOpenPhase(
	model: Pick<AnyModelPlan, "phases">,
): { n: number; title: string } | null {
	const phase = model.phases.find((item) => item.state !== "done");
	return phase ? { n: phase.n, title: phase.title } : null;
}

export function planCommandMessage(
	kind: PlanCommandKind,
	model: Pick<AnyModelPlan, "plan" | "phases">,
	workspaceName: string | null,
	{ toVoorman = false }: { toVoorman?: boolean } = {},
): MessageDescriptor {
	const { title, key } = model.plan;
	const workspace = workspaceName ?? key;
	if (kind === "continue" && toVoorman) {
		const phase = firstOpenPhase(model);
		return phase
			? msg({
					message: `Plan ${title} (${key}) stands still at phase ${phase.n}: ${phase.title}. First check whether a session already works on it; only when none does, start one.`,
				})
			: msg({
					message: `Plan ${title} (${key}) stands still. First check whether a session already works on it; only when none does, start one.`,
				});
	}
	switch (kind) {
		case "look":
			return msg({
				message: `Look at plan ${title} (${key}). What is it waiting for? Get it moving, and tell Tim only what he must do himself.`,
			});
		case "queue":
			return msg({
				message: `Put plan ${title} (${key}) in the queue and start it as soon as there is room.`,
			});
		case "start":
		case "continue": {
			const phase = firstOpenPhase(model);
			if (!phase) {
				return msg({
					message: `Continue plan ${title} (${key}). Follow the rules of the repo; questions go to the voorman.`,
				});
			}
			const { n, title: phaseTitle } = phase;
			return msg({
				message: `Continue plan ${title} (${key}) from phase ${n}: ${phaseTitle}. Follow the rules of the repo; questions go to the voorman.`,
			});
		}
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

/** A workspace name from the plan's branch, else its folder. */
export function workspaceNameFor(plan: {
	key: string;
	branch?: string | null;
}): string {
	return plan.branch?.split("/").filter(Boolean).at(-1) ?? plan.key;
}

function sessionRoute(recipient: PlanRecipient): PlanRoute {
	return {
		kind: "session",
		workspaceId: recipient.workspaceId,
		name: recipient.workspaceName,
		terminalId: recipient.terminalId,
		agent: recipient.agent,
	};
}

/** The one session whose status file names this plan; none or two give a reason. */
function confirmedSessionRoute(recipients: PlanRecipients): PlanRoute {
	const confirmed = recipients.sessions.filter((item) => item.confirmed);
	const [only] = confirmed;
	if (confirmed.length === 1 && only) return sessionRoute(only);
	return {
		kind: "none",
		reason: confirmed.length === 0 ? "no-session" : "several-sessions",
	};
}

/**
 * A workspace a new session may start in: tied by its session or its
 * branch. A workspace that only holds the plan's files is not one.
 */
function ownWorkspaces(model: Pick<AnyModelPlan, "plan">) {
	const own = (model.plan.workspaces ?? []).filter(
		(workspace) => workspace.link === "session" || workspace.link === "branch",
	);
	return [
		...own.filter((workspace) => workspace.link === "session"),
		...own.filter((workspace) => workspace.link === "branch"),
	];
}

/**
 * A workspace of the plan where an agent already runs, though its status
 * names no plan or another one. A new session there could do the same work.
 */
function busyPlanWorkspace(
	model: Pick<AnyModelPlan, "plan">,
	busyWorkspaceIds: ReadonlySet<string>,
) {
	return (model.plan.workspaces ?? []).find(
		(workspace) =>
			workspace.mergedIntoBase !== true &&
			busyWorkspaceIds.has(workspace.workspaceId),
	);
}

/**
 * Where work on the plan starts without the voorman: its one confirmed
 * session, else a new session in its own workspace, else a new workspace on
 * its branch. Never a new session while an agent runs in a plan workspace.
 */
export function chooseStartRoute(
	model: Pick<AnyModelPlan, "plan">,
	targets: Pick<PlanTargets, "recipients" | "busyWorkspaceIds">,
): PlanRoute {
	const session = confirmedSessionRoute(targets.recipients);
	if (session.kind === "session") return session;
	if (session.kind === "none" && session.reason === "several-sessions") {
		return session;
	}
	const busy = busyPlanWorkspace(model, targets.busyWorkspaceIds);
	if (busy) {
		return { kind: "none", reason: "session-runs", workspaceName: busy.name };
	}
	const open = ownWorkspaces(model).find(
		(workspace) => workspace.mergedIntoBase !== true,
	);
	if (open) {
		return { kind: "run", workspaceId: open.workspaceId, name: open.name };
	}
	return {
		kind: "create",
		name: workspaceNameFor(model.plan),
		branch: model.plan.branch ?? null,
	};
}

/**
 * Where a command goes: the living voorman for what he decides, the app
 * itself for "start now". He knows which sessions run, so a stalled plan
 * goes to him and never gets a second session past him.
 */
export function choosePlanRoute(
	kind: PlanCommandKind,
	model: Pick<AnyModelPlan, "plan">,
	status: Pick<PlanStatus, "next">,
	targets: PlanTargets,
): PlanRoute {
	const { voorman } = targets;
	const toVoorman: PlanRoute | null = voorman
		? {
				kind: "voorman",
				workspaceId: voorman.workspaceId,
				name: voorman.workspaceName,
				terminalId: voorman.terminalId,
				agent: voorman.agent,
			}
		: null;
	switch (kind) {
		case "start":
			return chooseStartRoute(model, targets);
		case "continue":
			return toVoorman ?? chooseStartRoute(model, targets);
		case "queue":
			return toVoorman ?? { kind: "queue-file" };
		case "files-done":
			return toVoorman ?? { kind: "queue-file" };
		case "clean-up": {
			if (toVoorman) return toVoorman;
			const own = ownWorkspaces(model);
			const workspace =
				(status.next?.kind === "clean-up"
					? own.find(
							(item) =>
								status.next?.kind === "clean-up" &&
								item.workspaceId === status.next.workspace.workspaceId,
						)
					: undefined) ?? own[0];
			return workspace
				? {
						kind: "run",
						workspaceId: workspace.workspaceId,
						name: workspace.name,
					}
				: { kind: "none", reason: "no-workspace" };
		}
		case "look":
			return toVoorman ?? confirmedSessionRoute(targets.recipients);
	}
}

/** The words on a button or menu item. */
export const PLAN_BUTTON_LABELS: Record<PlanButtonKind, MessageDescriptor> = {
	look: msg({ message: "Look at it" }),
	queue: msg({ message: "Plan it with the voorman" }),
	start: msg({ message: "Start now" }),
	continue: msg({ message: "Continue", context: "a stalled plan" }),
	"clean-up": msg({ message: "Clean up the workspace" }),
	mark: msg({ message: "Mark as done" }),
	reopen: msg({ message: "Set back to open" }),
	unqueue: msg({ message: "Take out of the queue" }),
};
