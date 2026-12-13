import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { formatClockTime } from "@superset/i18n/format";
import { ForYouCard } from "../../../ForYouCard";
import { ToneChip } from "../../../ToneChip";
import type { SharedCause } from "../../utils/sharedCausesOf";

/** Several PRs are red on one cause: the cause once, their numbers, and who looks for it. */
export function SharedCauseCard({ cause }: { cause: SharedCause }) {
	const { t } = useLingui();
	const count = cause.numbers.length;
	const step = cause.failingStep;
	const since = formatClockTime(cause.openedAt);
	const diagnosis: Record<SharedCause["diagnosis"], string> = {
		started: t({
			message: `One session looks for the cause. A repair of each pull request apart would do the same work ${count} times.`,
		}),
		"read-only": t({
			message:
				"Nobody looks for the cause: the planner only reads here, so it started no session for it.",
		}),
		"emergency-stop": t({
			message:
				"Nobody looks for the cause: the emergency stop is on, so the planner started no session for it.",
		}),
		none: t({ message: "Nobody looks for the cause yet." }),
	};
	return (
		<ForYouCard
			lead="bad"
			title={t({
				message: plural(count, {
					one: "Red · # pull request · one cause",
					other: "Red · # pull requests · one cause",
				}),
			})}
		>
			<div className="flex flex-col gap-2 px-4 py-3">
				<p className="m-0 font-semibold">
					{cause.cause ??
						t({
							message: `The step ${step} fails in all of them with the same error, since ${since}.`,
						})}
				</p>
				<code
					className="block truncate rounded bg-muted px-2 py-1 text-[12px]"
					title={cause.errorSignature}
				>
					{cause.errorSignature}
				</code>
				<p className="m-0 text-muted-foreground">
					{diagnosis[cause.diagnosis]}
				</p>
				<ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
					{cause.numbers.map((number) => (
						<li key={number}>
							<ToneChip tone="bad" dot={false}>
								#{number}
							</ToneChip>
						</li>
					))}
				</ul>
			</div>
		</ForYouCard>
	);
}
