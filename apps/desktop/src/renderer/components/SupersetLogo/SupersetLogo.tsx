import { BRAND } from "@superset/shared/brand";
import { cn } from "@superset/ui/utils";
import { useId } from "react";

interface SupersetLogoProps {
	className?: string;
	gradient?: boolean;
}

export function SupersetLogo({
	className,
	gradient = false,
}: SupersetLogoProps) {
	const reactId = useId();
	const gradientId = `superset-logo-gradient-${reactId}`;

	return (
		<svg
			width="400"
			height="50"
			viewBox="0 0 400 50"
			fill="none"
			xmlns="http://www.w3.org/2000/svg"
			className={cn("text-foreground", className)}
			aria-label={BRAND.NAME}
		>
			<title>{BRAND.NAME}</title>
			{gradient && (
				<defs>
					<linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="0%">
						<stop offset="0%" stopColor="currentColor" stopOpacity="0.35" />
						<stop offset="45%" stopColor="currentColor" stopOpacity="0.45" />
						<stop offset="50%" stopColor="currentColor" stopOpacity="1" />
						<stop offset="55%" stopColor="currentColor" stopOpacity="0.45" />
						<stop offset="100%" stopColor="currentColor" stopOpacity="0.35" />
						<animate
							attributeName="x1"
							values="-100%;100%;100%"
							keyTimes="0;0.55;1"
							dur="1.6s"
							repeatCount="indefinite"
						/>
						<animate
							attributeName="x2"
							values="0%;200%;200%"
							keyTimes="0;0.55;1"
							dur="1.6s"
							repeatCount="indefinite"
						/>
					</linearGradient>
				</defs>
			)}
			<rect width="50" height="50" rx="11" fill="#102F38" />
			<g
				transform="translate(25 25) scale(0.42) translate(-50 -50)"
				strokeLinecap="round"
				strokeWidth="25"
			>
				<path d="M22 38L78 62" stroke="#107E73" />
				<path d="M22 38L80 15" stroke="#4BE0C0" />
				<path d="M78 62L20 85" stroke="#B7E9D9" />
			</g>
			<path
				d="M70 0H100V10H70ZM110 0H140V10H110ZM150 0H160V10H150ZM190 0H200V10H190ZM210 0H220V10H210ZM230 0H240V10H230ZM270 0H280V10H270ZM290 0H310V10H290ZM330 0H360V10H330ZM370 0H380V10H370ZM390 0H400V10H390ZM70 10H80V20H70ZM110 10H120V20H110ZM130 10H140V20H130ZM150 10H160V20H150ZM190 10H200V20H190ZM210 10H220V20H210ZM230 10H250V20H230ZM260 10H280V20H260ZM290 10H300V20H290ZM310 10H320V20H310ZM330 10H340V20H330ZM370 10H380V20H370ZM390 10H400V20H390ZM70 20H100V30H70ZM110 20H120V30H110ZM130 20H140V30H130ZM150 20H160V30H150ZM190 20H200V30H190ZM210 20H220V30H210ZM230 20H240V30H230ZM250 20H260V30H250ZM270 20H280V30H270ZM290 20H300V30H290ZM310 20H320V30H310ZM330 20H350V30H330ZM370 20H380V30H370ZM390 20H400V30H390ZM90 30H100V40H90ZM110 30H120V40H110ZM130 30H140V40H130ZM150 30H160V40H150ZM190 30H200V40H190ZM210 30H220V40H210ZM230 30H240V40H230ZM270 30H280V40H270ZM290 30H300V40H290ZM310 30H320V40H310ZM330 30H340V40H330ZM370 30H380V40H370ZM390 30H400V40H390ZM70 40H100V50H70ZM110 40H140V50H110ZM150 40H180V50H150ZM190 40H220V50H190ZM230 40H240V50H230ZM270 40H280V50H270ZM290 40H310V50H290ZM330 40H360V50H330ZM380 40H390V50H380Z"
				fill={gradient ? `url(#${gradientId})` : "currentColor"}
			/>
		</svg>
	);
}
