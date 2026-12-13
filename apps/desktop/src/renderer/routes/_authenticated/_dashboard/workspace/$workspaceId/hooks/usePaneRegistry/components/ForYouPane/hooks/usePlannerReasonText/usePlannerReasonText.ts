import { useLingui } from "@lingui/react/macro";
import type { SnapshotProblemCode } from "@superset/host-service/planner-reasons";
import { formatClockTime } from "@superset/i18n/format";
import type {
	PlannerBoardData,
	PlannerPhase,
	PlannerReason,
} from "../usePlannerBoard";

type ReasonCode = PlannerReason["code"];
type Params = PlannerReason["params"];
type NextAction = PlannerPhase["nextAction"];
type Decision = PlannerPhase["decision"];
type Verdict = PlannerBoardData["checks"][number]["verdict"];
type Notification = PlannerBoardData["notifications"][number];

const text = (params: Record<string, unknown>, name: string): string => {
	const value = params[name];
	return value === null || value === undefined ? "?" : String(value);
};

/** The words for the planner's codes; the host sends codes with parameters, never text. */
export function usePlannerReasonText() {
	const { t } = useLingui();

	const problems: Record<SnapshotProblemCode, string> = {
		"unsupported-version": t({
			message: "a snapshot version this build cannot read",
		}),
		"invalid-schema": t({
			message: "a snapshot that does not follow the contract",
		}),
		"source-unknown": t({ message: "a source with an unknown state" }),
		"source-failed": t({ message: "a source that could not be read" }),
		stale: t({ message: "a measurement that is too old" }),
		"measured-in-future": t({ message: "a measurement time in the future" }),
		"plan-unreadable": t({
			message: "a plan that does not follow the contract",
		}),
		"pull-request-unreadable": t({
			message: "a pull request that does not follow the contract",
		}),
		"pull-requests-unwatched": t({
			message: "pull requests whose checks the planner cannot watch",
		}),
		"untrusted-version": t({
			message: "a producer version you have not trusted",
		}),
		"producer-missing": t({ message: "no producer script in the project" }),
		"producer-failed": t({ message: "a producer that stopped with an error" }),
		timeout: t({ message: "a producer that took too long" }),
		"output-too-large": t({ message: "producer output that is too large" }),
		"not-json": t({ message: "producer output that is not JSON" }),
	};
	const problemText = (code: string): string =>
		problems[code as SnapshotProblemCode] ?? code;

	const reasons: Record<ReasonCode, (params: Params) => string> = {
		ready: () => t({ message: "Ready to start: nothing blocks it" }),
		running: (p) => {
			const owner = text(p, "owner");
			return owner === "manual"
				? t({ message: "Running, started by hand" })
				: t({ message: "Running" });
		},
		"file-overlap": (p) => {
			const file = text(p, "file");
			const phase = text(p, "phase");
			return t({ message: `Waits: ${file} is also changed by phase ${phase}` });
		},
		"depends-on-open-phase": (p) => {
			const phase = text(p, "phase");
			return t({ message: `Waits for phase ${phase} to finish` });
		},
		"depends-unknown": () =>
			t({ message: "Waits: its dependencies are not known" }),
		"status-unknown": (p) =>
			p.of === "plan"
				? t({
						message:
							"Needs your decision: the project knows no status of its plan",
					})
				: t({
						message:
							"Needs your decision: the project knows no status of this phase",
					}),
		"plan-not-approved": (p) => {
			const status = text(p, "status");
			return t({ message: `Waits: the plan is not approved (${status})` });
		},
		"plan-paused": () => t({ message: "Waits: you paused this plan" }),
		"plan-limit-two-live": (p) => {
			const most = text(p, "most");
			return t({
				message: `Waits: this plan already has ${most} live sessions`,
			});
		},
		"capacity-full": (p) => {
			const used = text(p, "used");
			const most = text(p, "most");
			return p.heldForFinish
				? t({ message: "Waits: the last place is kept for finishing a plan" })
				: t({ message: `Waits: all places are taken (${used} of ${most})` });
		},
		"capacity-repair-only": (p) => {
			const percent = text(p, "percent");
			return t({
				message: `Waits: at ${percent}% weekly use only repairs start`,
			});
		},
		"capacity-small-work-only": (p) => {
			const percent = text(p, "percent");
			return t({
				message: `Waits: at ${percent}% weekly use only repairs and small work start`,
			});
		},
		"machine-busy": (p) => {
			const memory = text(p, "freeMemoryPercent");
			const load = text(p, "load15");
			return t({
				message: `Waits: this Mac is busy (${memory}% memory free, load ${load})`,
			});
		},
		"stale-measurement": (p) => {
			const source = text(p, "source");
			const at =
				typeof p.measuredAt === "number" ? formatClockTime(p.measuredAt) : "?";
			return t({ message: `Waits: ${source} was last measured at ${at}` });
		},
		"source-missing": (p) => {
			const source = text(p, "source");
			const problem = problemText(text(p, "problem"));
			return t({ message: `Waits: ${source} could not be read (${problem})` });
		},
		"files-unknown": () =>
			t({
				message:
					"Its plan does not list the files it changes, so it may clash with running work",
			}),
		"emergency-stop": () => t({ message: "Held by the emergency stop" }),
		"new-starts-paused": () => t({ message: "Held: new starts are paused" }),
		"owner-unknown": () =>
			t({ message: "Waits: nobody is known to own the running work" }),
		"existing-work-unlinked": () =>
			t({
				message: "Work on this phase exists already, but no session is on it",
			}),
		"pr-open": (p) => {
			const pr = text(p, "pr");
			return t({ message: `Pull request #${pr} is open` });
		},
		"in-review": (p) => {
			const pr = text(p, "pr");
			return t({ message: `In review in pull request #${pr}` });
		},
		done: () => t({ message: "Done" }),
		"no-file-overlap": (p) => {
			const phase = text(p, "phase");
			return t({
				message: `Phase ${phase} changes no file that running work changes`,
			});
		},
		"all-checks-pass": (p) => {
			const phase = text(p, "phase");
			return t({ message: `Every condition for phase ${phase} holds` });
		},
		"no-candidate": () => t({ message: "Nothing can start" }),
	};

	const groups: Partial<Record<ReasonCode, string>> = {
		"files-unknown": t({
			message: "The plan does not list the files of the phase",
		}),
		"status-unknown": t({ message: "The project knows no status of it" }),
		"plan-paused": t({ message: "You paused the plan" }),
		"plan-not-approved": t({ message: "The plan is not approved" }),
		"owner-unknown": t({
			message: "Nobody is known to own the running work",
		}),
		"existing-work-unlinked": t({
			message: "Work exists, but no session is on it",
		}),
		"depends-unknown": t({ message: "Its dependencies are not known" }),
	};

	const advice: Partial<Record<ReasonCode, string>> = {
		"files-unknown": t({
			message:
				"List the files in the phase file, or start it yourself from its plan",
		}),
		"status-unknown": t({ message: "Set its status in the project" }),
	};

	const nextActions: Record<NextAction, string | null> = {
		"register-assignment": t({ message: "Hand out the assignment" }),
		"link-existing-work": t({ message: "Link the existing work" }),
		"wait-for-phase": t({ message: "Wait for the earlier phase" }),
		"wait-for-review": t({ message: "Wait for the review" }),
		"wait-for-pull-request": t({ message: "Wait for the pull request" }),
		"wait-for-capacity": t({ message: "Wait for a free place" }),
		"wait-for-machine": t({ message: "Wait until the Mac is quieter" }),
		"wait-for-source": t({ message: "Wait for a fresh measurement" }),
		"wait-for-owner": t({ message: "Find out who owns the work" }),
		"wait-for-approval": t({ message: "Approve the plan" }),
		"resume-plan": t({ message: "Resume the plan" }),
		"resume-new-starts": t({ message: "Resume new starts" }),
		"release-emergency-stop": t({ message: "Turn the emergency stop off" }),
		decide: t({ message: "Decide by hand" }),
		none: null,
	};

	const decisions: Record<Decision, string> = {
		start: t({ message: "start" }),
		resume: t({ message: "resume" }),
		wait: t({ message: "wait" }),
		"needs-review": t({ message: "needs review" }),
		done: t({ message: "done" }),
	};

	const verdicts: Record<Verdict, string> = {
		"waiting-github": t({ message: "waits for GitHub" }),
		"waiting-server-queue": t({ message: "waits in the server queue" }),
		running: t({ message: "running" }),
		failed: t({ message: "failed" }),
		passed: t({ message: "passed" }),
		cancelled: t({ message: "cancelled" }),
		"stuck-no-runner": t({ message: "stuck: no runner" }),
		"stuck-in-queue": t({ message: "stuck in the server queue" }),
		"stuck-no-progress": t({ message: "stuck: no progress" }),
	};

	function notification(item: Notification): string {
		const number = text(item.params, "number");
		switch (item.kind) {
			case "check-stuck": {
				const minutes = text(item.params, "waitedMinutes");
				return t({
					message: `Check of #${number} has waited ${minutes} minutes`,
				});
			}
			case "check-failed":
				return t({ message: `Check of #${number} failed` });
			case "incident":
				return t({ message: "Several pull requests fail on the same step" });
			case "repair-decision":
				return t({
					message: `#${number} failed two repairs: decide how to go on`,
				});
		}
	}

	return {
		reason: (reason: PlannerReason) => reasons[reason.code](reason.params),
		/** The heading over the phases that stand still for the same reason. */
		group: (reason: PlannerReason) =>
			groups[reason.code] ?? reasons[reason.code](reason.params),
		nextAction: (action: NextAction) => nextActions[action],
		/** What the user can do about phases that stand still for this reason. */
		advice: (phase: Pick<PlannerPhase, "reason" | "nextAction">) =>
			advice[phase.reason.code] ?? nextActions[phase.nextAction],
		decision: (decision: Decision) => decisions[decision],
		verdict: (verdict: Verdict) => verdicts[verdict],
		notification,
		problem: problemText,
		problemCodes: Object.keys(problems) as SnapshotProblemCode[],
		codes: Object.keys(reasons) as ReasonCode[],
	};
}
