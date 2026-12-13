import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { useState } from "react";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { ForYouCard } from "../../../ForYouCard";
import { headAndBody } from "../../utils/headAndBody";
import type { ReportAbout, ReportLineModel } from "../../utils/reportLines";
import { MoreText } from "../MoreText";

interface ReportNightLogProps {
	lines: ReportLineModel[];
	onOpenPlan?: (planKey: string) => void;
	/** Puts "About …:" in the answer box; absent once the report is answered. */
	onReact?: (about: ReportAbout) => void;
}

/** What the writer noted about the night, closed until asked for; each line starts with its first sentence. */
export function ReportNightLog({
	lines,
	onOpenPlan,
	onReact,
}: ReportNightLogProps) {
	const { t } = useLingui();
	const [open, setOpen] = useState(false);
	const openUrl = electronTrpc.external.openUrl.useMutation();
	return (
		<ForYouCard
			title={t({ message: `Night log · ${lines.length}` })}
			aside={
				<Button
					variant="ghost"
					size="xs"
					aria-expanded={open}
					onClick={() => setOpen((current) => !current)}
				>
					{open ? <Trans>Hide</Trans> : <Trans>Show</Trans>}
				</Button>
			}
		>
			{open && (
				<ul className="m-0 flex list-none flex-col divide-y divide-border p-0">
					{lines.map((line) => {
						const { head, body } = headAndBody(
							line.text,
							line.short,
							line.detail,
						);
						const { about, link, planKey } = line;
						return (
							<li
								key={line.key}
								className="flex min-w-0 items-start justify-between gap-3 px-4 py-2.5"
							>
								<MoreText
									head={head}
									body={body}
									more={t({ message: "Details" })}
									less={t({ message: "Less" })}
								/>
								<span className="flex shrink-0 items-center gap-1">
									{about && onReact && (
										<Button
											variant="ghost"
											size="xs"
											className="text-muted-foreground"
											onClick={() => onReact(about)}
										>
											<Trans>React</Trans>
										</Button>
									)}
									{planKey && onOpenPlan && (
										<Button
											variant="outline"
											size="xs"
											onClick={() => onOpenPlan(planKey)}
										>
											<Trans>Open plan</Trans>
										</Button>
									)}
									{link && (
										<Button
											variant="outline"
											size="xs"
											onClick={() => openUrl.mutate(link)}
										>
											<Trans>Open</Trans>
										</Button>
									)}
								</span>
							</li>
						);
					})}
				</ul>
			)}
		</ForYouCard>
	);
}
