import { Trans, useLingui } from "@lingui/react/macro";
import { formatDate } from "@superset/i18n/format";
import { Fragment, type ReactNode } from "react";
import type { Proposal } from "../../../../hooks/useProposals";
import { ProposalDecisionText } from "../../../ProposalDecisionText";
import { ProposalEvidence } from "../ProposalEvidence";

function Fact({ name, children }: { name: ReactNode; children: ReactNode }) {
	return (
		<div className="grid gap-px @[640px]:grid-cols-[120px_minmax(0,1fr)] @[640px]:gap-3">
			<dt className="text-xs font-semibold text-muted-foreground @[640px]:pt-0.5">
				{name}
			</dt>
			<dd className="m-0 min-w-0 [overflow-wrap:anywhere] [text-wrap:pretty]">
				{children}
			</dd>
		</div>
	);
}

/** The advice and what it rests on, one line per subject; what the round did not write stays away. */
export function ProposalFacts({
	proposal,
	onOpenUrl,
}: {
	proposal: Proposal;
	onOpenUrl: (url: string) => void;
}) {
	const { t } = useLingui();
	const earlier = proposal.previousDecisions ?? [];
	return (
		<dl className="m-0 grid max-w-[76ch] gap-2 text-[13.5px] leading-relaxed">
			<Fact name={<Trans>Advice</Trans>}>
				<b className="font-semibold">{proposal.recommendation}</b>
			</Fact>
			{proposal.expectedEffect && (
				<Fact name={<Trans>Expected effect</Trans>}>
					{proposal.expectedEffect}
				</Fact>
			)}
			<Fact name={<Trans context="how much work it is">Size</Trans>}>
				{proposal.effort}
			</Fact>
			{proposal.whyNow && (
				<Fact name={<Trans>Why now</Trans>}>{proposal.whyNow}</Fact>
			)}
			{(proposal.evidence.length > 0 || proposal.reportUrl) && (
				<Fact name={<Trans>Sources</Trans>}>
					<ProposalEvidence proposal={proposal} onOpenUrl={onOpenUrl} />
				</Fact>
			)}
			{earlier.length > 0 && (
				<Fact name={<Trans>Earlier</Trans>}>
					{earlier.map((item) => {
						const date = item.decidedAt
							? formatDate(Date.parse(item.decidedAt), {
									day: "numeric",
									month: "long",
									year: "numeric",
								})
							: null;
						return (
							<Fragment key={item.revision}>
								<span className="block text-muted-foreground">
									{[
										t({ message: `Version ${item.revision}` }),
										item.decidedBy,
										date,
									]
										.filter(Boolean)
										.join(" · ")}
									{": "}
									{item.decision === "later" ? (
										<Trans context="put a proposal aside">Later</Trans>
									) : (
										<ProposalDecisionText decision={item.decision} />
									)}
									{item.note && `, "${item.note}"`}
								</span>
							</Fragment>
						);
					})}
				</Fact>
			)}
		</dl>
	);
}
