import { cn } from "@superset/ui/utils";
import { useId, useState } from "react";

interface MoreTextProps {
	head: string;
	/** What opens under the head; null leaves the head alone. */
	body: string | null;
	more: string;
	less: string;
	headClassName?: string;
}

/** One line that says the short thing, with the long thing one click away. */
export function MoreText({
	head,
	body,
	more,
	less,
	headClassName,
}: MoreTextProps) {
	const [open, setOpen] = useState(false);
	const bodyId = useId();
	return (
		<span className="min-w-0 break-words [overflow-wrap:anywhere]">
			<span className={headClassName}>{head}</span>
			{body && (
				<>
					{" "}
					<button
						type="button"
						aria-expanded={open}
						aria-controls={bodyId}
						onClick={() => setOpen((current) => !current)}
						className="rounded-sm text-xs text-muted-foreground underline decoration-dotted underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
					>
						{open ? less : more}
					</button>
					<span
						id={bodyId}
						hidden={!open}
						className={cn(
							"mt-1.5 whitespace-pre-wrap rounded-md bg-muted/60 px-2.5 py-2 text-xs text-muted-foreground",
							open && "block",
						)}
					>
						{body}
					</span>
				</>
			)}
		</span>
	);
}
