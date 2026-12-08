import { StatusIndicator } from "renderer/screens/main/components/StatusIndicator";
import type { PaneStatus } from "shared/tabs-types";

export function AgentDot({ status }: { status: PaneStatus }) {
	if (status === "idle") {
		return (
			<span
				aria-hidden
				className="size-1.5 shrink-0 rounded-full ring-[1.5px] ring-muted-foreground/60 ring-inset"
			/>
		);
	}
	return <StatusIndicator status={status} />;
}
