import { useLingui } from "@lingui/react/macro";
import type { Proposal } from "../../../../hooks/useProposals";

const LINK =
	"w-fit max-w-full text-left text-sky-700 underline underline-offset-[3px] hover:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-sky-400";

/** The sources of a proposal; one the user may not open says so without its name. */
export function ProposalEvidence({
	proposal,
	onOpenUrl,
}: {
	proposal: Proposal;
	onOpenUrl: (url: string) => void;
}) {
	const { t } = useLingui();
	const sources = proposal.evidence.map(({ kind, label, url, visible }) => ({
		url,
		label: visible
			? (label ??
				(kind === "research"
					? t({ message: "Research of this round" })
					: t({ message: "Internal source" })))
			: t({ message: "Source you have no access to" }),
		visible,
	}));
	if (proposal.reportUrl) {
		sources.push({
			url: proposal.reportUrl,
			label: t({ message: "The whole report" }),
			visible: true,
		});
	}
	return (
		<ul className="m-0 flex list-none flex-col gap-0.5 p-0">
			{sources.map(({ url, label, visible }, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: sources have no id and never reorder
				<li key={index} className="flex min-w-0">
					{url ? (
						<button
							type="button"
							className={LINK}
							onClick={() => onOpenUrl(url)}
						>
							{label}
						</button>
					) : (
						<span className={visible ? undefined : "text-muted-foreground"}>
							{label}
						</span>
					)}
				</li>
			))}
		</ul>
	);
}
