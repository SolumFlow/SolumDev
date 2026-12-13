import { useLingui } from "@lingui/react/macro";
import type {
	CheckAttemptInput,
	CheckFailure,
	ChecksVerdict,
	PhaseNextStep,
	PhaseProgress,
	PullRequestStage,
} from "../../utils/phaseStatus";

/** The words for a phase status, the same in every view. */
export function usePhaseStatusText() {
	const { t } = useLingui();
	const stage: Record<PullRequestStage, string> = {
		draft: t({ message: "draft" }),
		open: t({ message: "open" }),
		"merge-queue": t({ message: "in the merge queue" }),
		"changes-requested": t({ message: "changes requested" }),
		merged: t({ message: "merged" }),
		closed: t({ message: "closed without merge" }),
		unknown: t({ message: "not read yet" }),
	};
	const checks: Record<ChecksVerdict, string> = {
		passed: t({ message: "checks passed" }),
		failed: t({ message: "checks failed" }),
		running: t({ message: "check running" }),
		queued: t({ message: "check waits in the queue" }),
		outstanding: t({ message: "check outstanding" }),
		unconfirmed: t({ message: "a required check did not run" }),
		missing: t({ message: "no check result yet" }),
	};
	const outcome: Record<CheckAttemptInput["outcome"], string> = {
		passed: t({ message: "passed" }),
		failed: t({ message: "failed" }),
		cancelled: t({ message: "cancelled" }),
		unknown: t({ message: "unknown" }),
	};
	const progress: Record<PhaseProgress, string | null> = {
		todo: null,
		started: null,
		review: t({ message: "in review" }),
		"ready-to-merge": t({ message: "ready to merge" }),
		"in-dev": t({ message: "In dev · acceptance open" }),
		done: null,
		cancelled: null,
	};

	function failure(item: CheckFailure): string {
		const name = item.name;
		const error = item.firstError;
		return error ? t({ message: `${name}: ${error}` }) : name;
	}

	function next(step: PhaseNextStep): string | null {
		const signal = step.signal;
		const pr = signal?.kind === "pull-request" ? signal.pr.number : null;
		switch (step.verb) {
			case "answer":
				return t({ message: "Next: you answer the session's question" });
			case "do": {
				const title = signal?.kind === "action" ? signal.title : "";
				return t({ message: `Next: you do “${title}”` });
			}
			case "fix":
				return step.owner === "session"
					? t({ message: `Next: the session fixes PR #${pr}` })
					: t({ message: `Next: the voorman has PR #${pr} fixed` });
			case "merge":
				return pr === null
					? t({ message: "Next: the voorman merges" })
					: t({ message: `Next: the voorman merges PR #${pr}` });
			case "accept":
				return t({ message: "Next: you accept the phase in dev" });
			case "wait": {
				if (signal?.kind === "dependency") {
					const phase = signal.phase;
					return t({ message: `Waits for phase ${phase}` });
				}
				if (signal?.kind === "action") {
					const title = signal.title;
					return t({ message: `Waits for “${title}”` });
				}
				if (
					signal?.kind === "pull-request" &&
					["running", "queued", "outstanding"].includes(signal.pr.checks)
				)
					return t({ message: `Waits for the check of PR #${pr}` });
				return pr === null
					? null
					: t({ message: `Waits for the review of PR #${pr}` });
			}
			case "work": {
				const name = signal?.kind === "session" ? signal.name : "";
				return signal?.kind === "session" && !signal.working
					? t({ message: `${name} has this phase and is idle` })
					: t({ message: `Next: ${name} works on it` });
			}
			case "start":
			case "none":
				return null;
		}
	}

	return { stage, checks, outcome, progress, failure, next };
}
