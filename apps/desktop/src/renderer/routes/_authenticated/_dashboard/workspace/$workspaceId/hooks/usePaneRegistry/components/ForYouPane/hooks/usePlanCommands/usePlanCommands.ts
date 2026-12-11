import { useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { toast } from "@superset/ui/sonner";
import { useMemo } from "react";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import type { SessionActions } from "../../../SessionsPane/hooks/useSessionActions";
import type { SessionRow } from "../../../SessionsPane/utils/deriveSessionRows";
import type {
	ActionInput,
	ModelPlan,
	QuestionSetInput,
} from "../../utils/buildForYouModel";
import {
	choosePlanCommandTarget,
	findLivingVoorman,
	type PlanCommandKind,
	type PlanCommandTarget,
	planCommandMessage,
} from "../../utils/planCommands";

const COMMAND_AGENT = "claude";

type AnyModelPlan = ModelPlan<ActionInput, QuestionSetInput>;

export interface PlanCommands {
	targetFor: (model: AnyModelPlan) => PlanCommandTarget;
	/** Sends the command at once; resolves true when it went out. */
	send: (kind: PlanCommandKind, model: AnyModelPlan) => Promise<boolean>;
	markDone: (model: AnyModelPlan) => Promise<void>;
	reopen: (model: AnyModelPlan) => Promise<void>;
	voormanAlive: boolean;
}

/** Commands from a plan to the voorman, or to a new session when he is not there. */
export function usePlanCommands({
	rows,
	now,
	sendMessage,
	marks,
}: {
	rows: SessionRow[];
	now: number;
	sendMessage: SessionActions["sendMessage"];
	marks: {
		set: (plan: string) => Promise<void>;
		clear: (plan: string) => Promise<void>;
	};
}): PlanCommands {
	const { t, i18n } = useLingui();
	const { activeHostUrl } = useLocalHostService();
	return useMemo(() => {
		const targetFor = (model: AnyModelPlan) =>
			choosePlanCommandTarget(model, rows, now);
		const workspaceName = (model: AnyModelPlan) => {
			const target = targetFor(model);
			return target.kind === "new-session"
				? target.name
				: ((model.plan.workspaces ?? []).find(
						(workspace) => workspace.mergedIntoBase !== true,
					)?.name ??
						model.plan.workspaces?.[0]?.name ??
						null);
		};
		const send = async (kind: PlanCommandKind, model: AnyModelPlan) => {
			const target = targetFor(model);
			const text = i18n._(
				planCommandMessage(kind, model.plan, workspaceName(model)),
			);
			if (target.kind === "voorman") return sendMessage(target, text);
			if (target.kind === "none" || !activeHostUrl) {
				toast.error(
					t({ message: "No voorman and no workspace for this plan" }),
				);
				return false;
			}
			try {
				await getHostServiceClientByUrl(activeHostUrl).agents.run.mutate({
					workspaceId: target.workspaceId,
					agent: COMMAND_AGENT,
					prompt: text,
				});
				toast.success(t({ message: `A session starts in ${target.name}` }));
				return true;
			} catch (error) {
				toast.error(errorMessage(error));
				return false;
			}
		};
		const voorman = findLivingVoorman(rows, now);
		return {
			targetFor,
			send,
			voormanAlive: voorman !== null,
			markDone: async (model) => {
				try {
					await marks.set(model.plan.key);
					toast.success(
						t({ message: `${model.plan.title} is marked as done` }),
					);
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
						i18n._(planCommandMessage("files-done", model.plan, null)),
					);
				}
			},
			reopen: async (model) => {
				try {
					await marks.clear(model.plan.key);
				} catch (error) {
					toast.error(errorMessage(error));
				}
			},
		};
	}, [rows, now, sendMessage, marks, t, i18n, activeHostUrl]);
}
