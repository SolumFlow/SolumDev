import { useLingui } from "@lingui/react/macro";
import { cn } from "@superset/ui/utils";
import { LuGlobe } from "react-icons/lu";
import type { DashboardSidebarPort } from "renderer/routes/_authenticated/_dashboard/components/DashboardSidebar/hooks/useDashboardSidebarPortsData";
import { usePortOpenActions } from "renderer/routes/_authenticated/_dashboard/components/DashboardSidebar/hooks/usePortOpenActions";

interface PortButtonProps {
	port: DashboardSidebarPort;
	label?: string;
	className?: string;
}

export function PortButton({ port, label, className }: PortButtonProps) {
	const { t } = useLingui();
	const { openPrimary } = usePortOpenActions(port);
	return (
		<button
			type="button"
			title={t({ message: `Open localhost:${port.port}` })}
			onClick={(event) => {
				event.stopPropagation();
				openPrimary();
			}}
			className={cn(
				"inline-flex items-center gap-1 rounded-md border border-border bg-background px-1.5 font-mono text-[11.5px] leading-5 transition-colors hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
				className,
			)}
		>
			<LuGlobe aria-hidden className="size-3" />
			{label ?? `:${port.port}`}
		</button>
	);
}
