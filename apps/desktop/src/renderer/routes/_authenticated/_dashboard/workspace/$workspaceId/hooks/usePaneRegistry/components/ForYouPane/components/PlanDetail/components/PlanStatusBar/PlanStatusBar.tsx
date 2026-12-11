import { useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { useEffect, useRef, useState } from "react";
import type { PlanCommands } from "../../../../hooks/usePlanCommands";
import { usePlanNextText } from "../../../../hooks/usePlanNextText";
import {
	availablePlanCommands,
	PLAN_COMMAND_LABELS,
	type PlanCommandKind,
} from "../../../../utils/planCommands";
import { PlanStatusChip } from "../../../PlanStatusChip";
import type { PlanTableEntry } from "../../../PlanTable";

/** A sent command keeps its button off this long, so a double click sends it once. */
export const COMMAND_COOLDOWN_MS = 10_000;

type ButtonKind = Exclude<PlanCommandKind, "files-done"> | "mark" | "reopen";

interface PlanStatusBarProps {
	entry: PlanTableEntry;
	commands: PlanCommands;
	now: number;
}

/** How the plan stands, what it needs, and what the voorman can do about it. */
export function PlanStatusBar({ entry, commands, now }: PlanStatusBarProps) {
	const { t, i18n } = useLingui();
	const nextText = usePlanNextText(now);
	const { model, status, marked } = entry;
	const [cooling, setCooling] = useState<ReadonlySet<ButtonKind>>(new Set());
	const timers = useRef<number[]>([]);
	useEffect(
		() => () => {
			for (const timer of timers.current) window.clearTimeout(timer);
		},
		[],
	);
	const target = commands.targetFor(model);
	const kinds = availablePlanCommands(status.kind);

	const run = (kind: ButtonKind, action: () => Promise<unknown>) => {
		setCooling((previous) => new Set(previous).add(kind));
		timers.current.push(
			window.setTimeout(() => {
				setCooling((previous) => {
					const next = new Set(previous);
					next.delete(kind);
					return next;
				});
			}, COMMAND_COOLDOWN_MS),
		);
		void action();
	};

	const where =
		target.kind === "voorman"
			? t({ message: "Commands go to the voorman." })
			: target.kind === "new-session"
				? t({ message: `Commands start a session in ${target.name}.` })
				: t({ message: "No voorman and no workspace for this plan" });
	const text = nextText(status.next);

	return (
		<section
			aria-label={t({ message: "Status" })}
			className="flex flex-wrap items-start gap-x-6 gap-y-3 rounded-[10px] border border-border bg-card px-3.5 py-3"
		>
			<div className="flex min-w-0 flex-1 basis-64 flex-col items-start gap-1">
				<PlanStatusChip kind={status.kind} />
				{text && (
					<p className="m-0 break-words text-[12.5px] [overflow-wrap:anywhere]">
						{text}
					</p>
				)}
			</div>
			<div className="flex flex-col items-end gap-1.5">
				<div className="flex flex-wrap justify-end gap-1.5">
					{kinds.map((kind) => (
						<Button
							key={kind}
							size="sm"
							variant={kind === "finish" ? "default" : "outline"}
							disabled={cooling.has(kind) || target.kind === "none"}
							onClick={() => run(kind, () => commands.send(kind, model))}
						>
							{i18n._(PLAN_COMMAND_LABELS[kind])}
						</Button>
					))}
					{marked ? (
						<Button
							size="sm"
							variant="ghost"
							disabled={cooling.has("reopen")}
							onClick={() => run("reopen", () => commands.reopen(model))}
						>
							{t({ message: "Set back to open" })}
						</Button>
					) : (
						status.kind !== "done" && (
							<Button
								size="sm"
								variant="ghost"
								disabled={cooling.has("mark")}
								onClick={() => run("mark", () => commands.markDone(model))}
							>
								{t({ message: "Mark as done" })}
							</Button>
						)
					)}
				</div>
				{kinds.length > 0 && (
					<p className="m-0 text-[11px] text-muted-foreground">{where}</p>
				)}
			</div>
		</section>
	);
}
