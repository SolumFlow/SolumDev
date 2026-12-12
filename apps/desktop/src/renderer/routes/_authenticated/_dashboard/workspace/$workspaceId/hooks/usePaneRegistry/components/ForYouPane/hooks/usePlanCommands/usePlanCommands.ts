import { useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { toast } from "@superset/ui/sonner";
import { useMemo } from "react";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import { useWorkspaceCreates } from "renderer/stores/workspace-creates";
import type { SessionActions } from "../../../SessionsPane/hooks/useSessionActions";
import type { SessionRow } from "../../../SessionsPane/utils/deriveSessionRows";
import type {
	ActionInput,
	ModelPlan,
	QuestionSetInput,
} from "../../utils/buildForYouModel";
import {
	choosePlanRoute,
	findLivingVoorman,
	isPlanCommand,
	type PlanButtonKind,
	type PlanCommandKind,
	type PlanRoute,
	planCommandMessage,
} from "../../utils/planCommands";
import { planMessageFromTim } from "../../utils/planMessage";
import type { PlanStatus } from "../../utils/planStatus";
import type { StartLoad } from "../../utils/startLoad";
import type { PlanMarks } from "../usePlanMarks";
import { useStartLoad } from "../useStartLoad";

const COMMAND_AGENT = "claude";

type AnyModelPlan = ModelPlan<ActionInput, QuestionSetInput>;

/** A plan and how it stands: what every command needs. */
export interface PlanCommandSubject {
	model: AnyModelPlan;
	status: Pick<PlanStatus, "kind" | "next" | "rows">;
}

export interface PlanCommands {
	routeFor: (kind: PlanCommandKind, subject: PlanCommandSubject) => PlanRoute;
	/** Sends the command at once; resolves true when it went out. */
	send: (
		kind: PlanCommandKind,
		subject: PlanCommandSubject,
	) => Promise<boolean>;
	/** Sends the user's own words about the plan, with the plan named in front. */
	sendText: (text: string, subject: PlanCommandSubject) => Promise<boolean>;
	markDone: (model: AnyModelPlan) => Promise<void>;
	reopen: (model: AnyModelPlan) => Promise<void>;
	/** What a button of the plan does. */
	press: (
		button: PlanButtonKind,
		subject: PlanCommandSubject,
	) => Promise<unknown>;
	voormanAlive: boolean;
	/** How busy this Mac is, shown under a button that starts a session. */
	startLoad: StartLoad;
}

/** Commands from a plan to the voorman, to its session, or to a new workspace. */
export function usePlanCommands({
	rows,
	now,
	projectId,
	sendMessage,
	marks,
}: {
	rows: SessionRow[];
	now: number;
	projectId: string | null;
	sendMessage: SessionActions["sendMessage"];
	marks: Pick<PlanMarks, "set" | "clear" | "queued">;
}): PlanCommands {
	const startLoad = useStartLoad();
	const { t, i18n } = useLingui();
	const { activeHostUrl, machineId } = useLocalHostService();
	const { submit } = useWorkspaceCreates();
	return useMemo(() => {
		const routeFor = (kind: PlanCommandKind, subject: PlanCommandSubject) =>
			choosePlanRoute(kind, subject.model, subject.status, rows, now);

		const deliver = async (
			route: PlanRoute,
			text: string,
			model: AnyModelPlan,
		): Promise<boolean> => {
			switch (route.kind) {
				case "voorman":
				case "session":
					return sendMessage(route, text);
				case "queue-file":
					return false;
				case "run": {
					if (!activeHostUrl) {
						toast.error(t({ message: "The host service does not answer" }));
						return false;
					}
					try {
						await getHostServiceClientByUrl(activeHostUrl).agents.run.mutate({
							workspaceId: route.workspaceId,
							agent: COMMAND_AGENT,
							prompt: text,
						});
						toast.success(t({ message: `A session starts in ${route.name}` }));
						return true;
					} catch (error) {
						toast.error(errorMessage(error));
						return false;
					}
				}
				case "create": {
					if (!projectId || !machineId) {
						toast.error(t({ message: "The host service does not answer" }));
						return false;
					}
					const { name, branch } = route;
					const { completed } = submit({
						hostId: machineId,
						snapshot: {
							id: crypto.randomUUID(),
							projectId,
							name,
							...(branch
								? { branch, skipBranchPrefix: branch.includes("/") }
								: {}),
							agents: [{ agent: COMMAND_AGENT, prompt: text }],
						},
					});
					toast.promise(
						completed.then((outcome) => {
							if (!outcome.ok) throw new Error(outcome.error);
						}),
						{
							loading: t({ message: `Making workspace ${name}…` }),
							success: t({
								message: `Workspace ${name} is ready; a session works on ${model.plan.title}`,
							}),
							error: (error) =>
								error instanceof Error
									? error.message
									: t({ message: "Failed to create workspace" }),
						},
					);
					return completed.then((outcome) => outcome.ok);
				}
			}
		};

		const workspaceNameOf = (route: PlanRoute, model: AnyModelPlan) =>
			route.kind === "run" || route.kind === "create"
				? route.name
				: (model.plan.workspaces?.[0]?.name ?? null);

		const send = async (kind: PlanCommandKind, subject: PlanCommandSubject) => {
			const { model } = subject;
			const route = routeFor(kind, subject);
			const text = i18n._(
				planCommandMessage(kind, model, workspaceNameOf(route, model)),
			);
			if (kind === "queue") {
				try {
					await marks.set(model.plan.key, "queued");
				} catch (error) {
					toast.error(errorMessage(error));
					return false;
				}
				if (route.kind === "queue-file") {
					toast.success(
						t({ message: `${model.plan.title} is in the voorman's queue` }),
					);
					return true;
				}
				return deliver(route, text, model);
			}
			const sent = await deliver(route, text, model);
			if (
				sent &&
				(kind === "start" || kind === "continue") &&
				marks.queued.has(model.plan.key)
			) {
				await marks.clear(model.plan.key).catch(() => undefined);
			}
			return sent;
		};

		const sendText = async (text: string, subject: PlanCommandSubject) => {
			const { model } = subject;
			return deliver(
				routeFor("look", subject),
				i18n._(planMessageFromTim(model.plan, text)),
				model,
			);
		};

		const voorman = findLivingVoorman(rows, now);
		const markDone = async (model: AnyModelPlan) => {
			try {
				await marks.set(model.plan.key, "done");
				toast.success(t({ message: `${model.plan.title} is marked as done` }));
			} catch (error) {
				toast.error(errorMessage(error));
				return;
			}
			if (voorman?.agentTerminalId) {
				await sendMessage(
					{
						workspaceId: voorman.workspaceId,
						name: voorman.name,
						terminalId: voorman.agentTerminalId,
					},
					i18n._(planCommandMessage("files-done", model, null)),
				);
			}
		};
		const reopen = async (model: AnyModelPlan) => {
			try {
				await marks.clear(model.plan.key);
			} catch (error) {
				toast.error(errorMessage(error));
			}
		};
		return {
			routeFor,
			send,
			sendText,
			voormanAlive: voorman !== null,
			startLoad,
			markDone,
			reopen,
			press: (button, subject) => {
				if (isPlanCommand(button)) return send(button, subject);
				return button === "mark"
					? markDone(subject.model)
					: reopen(subject.model);
			},
		};
	}, [
		rows,
		now,
		projectId,
		sendMessage,
		marks,
		t,
		i18n,
		activeHostUrl,
		machineId,
		submit,
		startLoad,
	]);
}
