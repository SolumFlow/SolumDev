import { useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { LuExternalLink, LuFileText } from "react-icons/lu";
import type { QuestionLink } from "../../../../utils/questionLinks";

interface QuestionLinksProps {
	links: QuestionLink[];
	onOpen: (link: QuestionLink) => void;
}

/** One button for each thing to look at before answering. */
export function QuestionLinks({ links, onOpen }: QuestionLinksProps) {
	const { t } = useLingui();
	if (links.length === 0) return null;
	return (
		<div className="flex flex-wrap items-center gap-2">
			{links.map((link) => (
				<Button
					key={link.url}
					size="sm"
					variant="outline"
					title={link.url}
					onClick={() => onOpen(link)}
				>
					{link.slug ? <LuFileText /> : <LuExternalLink />}
					{link.label ??
						(link.slug
							? t({ message: "Open page" })
							: t({ message: `Open ${link.host}` }))}
				</Button>
			))}
		</div>
	);
}
