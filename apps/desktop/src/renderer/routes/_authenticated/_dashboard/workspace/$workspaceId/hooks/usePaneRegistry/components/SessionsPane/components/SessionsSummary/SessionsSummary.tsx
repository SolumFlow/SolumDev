import { useLingui } from "@lingui/react/macro";
import type { SessionRow } from "../../utils/deriveSessionRows";
import { type SessionTone, toneChipClass } from "../../utils/sessionTone";

export function SessionsSummary({ rows }: { rows: SessionRow[] }) {
	const { t } = useLingui();
	const count = (kinds: SessionRow["waitingOn"]["kind"][]) =>
		rows.filter((row) => kinds.includes(row.waitingOn.kind)).length;
	const waiting = count(["you", "questions", "stale-check"]);
	const failed = count(["failed"]);
	const onServer = count(["queued", "check-running"]);
	const working = rows.filter((row) => row.agentStatus === "working").length;
	const chips: Array<{ tone: SessionTone; value: number; label: string }> = [
		{ tone: "you", value: waiting, label: t({ message: "waiting on you" }) },
		{ tone: "bad", value: failed, label: t({ message: "failed" }) },
		{
			tone: "info",
			value: onServer,
			label: t({ message: "on the test server" }),
		},
		{ tone: "go", value: working, label: t({ message: "working" }) },
	];
	return (
		<span className="flex flex-wrap gap-1.5">
			{chips
				.filter((chip) => chip.value > 0 || chip.tone === "go")
				.map((chip) => (
					<span key={chip.tone} className={toneChipClass(chip.tone)}>
						<b className="font-bold">{chip.value}</b> {chip.label}
					</span>
				))}
			<span className={toneChipClass("mute")}>
				<b className="font-bold">{rows.length}</b> {t({ message: "sessions" })}
			</span>
		</span>
	);
}
