import type { ReactNode } from "react";
import { ForYouCard } from "../ForYouCard";

interface EmptyListProps {
	title: ReactNode;
	children: ReactNode;
}

/** A list with nothing in it, and what brings something here. */
export function EmptyList({ title, children }: EmptyListProps) {
	return (
		<ForYouCard>
			<div className="flex flex-col items-center gap-1 px-4 py-9 text-center">
				<b className="text-[14px] font-semibold">{title}</b>
				<span className="text-muted-foreground">{children}</span>
			</div>
		</ForYouCard>
	);
}
