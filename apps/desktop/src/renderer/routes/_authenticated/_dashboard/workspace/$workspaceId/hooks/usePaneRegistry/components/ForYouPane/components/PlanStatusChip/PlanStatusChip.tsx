import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import {
	type SessionTone,
	toneChipClass,
} from "../../../SessionsPane/utils/sessionTone";
import type { PlanStatusKind } from "../../utils/planStatus";

export const PLAN_STATUS_LABELS: Record<PlanStatusKind, MessageDescriptor> = {
	you: msg({ message: "Waiting on you" }),
	check: msg({ message: "Check" }),
	running: msg({ message: "Running" }),
	stuck: msg({ message: "Quiet" }),
	"done-open": msg({ message: "Done, not cleaned up" }),
	later: msg({ message: "Not started" }),
	done: msg({ message: "Done" }),
};

const TONE: Record<PlanStatusKind, SessionTone> = {
	you: "you",
	check: "info",
	running: "go",
	stuck: "you",
	"done-open": "ok",
	later: "mute",
	done: "ok",
};

const DASHED = new Set<PlanStatusKind>(["stuck", "done-open"]);

export function PlanStatusChip({ kind }: { kind: PlanStatusKind }) {
	const { i18n } = useLingui();
	return (
		<span
			className={toneChipClass(
				TONE[kind],
				DASHED.has(kind) ? "border-dashed" : undefined,
			)}
		>
			{kind !== "later" && (
				<span className="size-1.5 shrink-0 rounded-full bg-current" />
			)}
			{i18n._(PLAN_STATUS_LABELS[kind])}
		</span>
	);
}
