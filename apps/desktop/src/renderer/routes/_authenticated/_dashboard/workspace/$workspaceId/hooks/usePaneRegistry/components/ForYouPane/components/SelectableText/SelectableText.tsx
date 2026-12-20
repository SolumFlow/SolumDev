import { cn } from "@superset/ui/utils";
import { type ComponentProps, useRef } from "react";

const DRAG_DISTANCE = 4;

/**
 * Text in here can be selected and copied, also on a row or an answer that is a
 * button: the click that ends a selection does not press the button.
 */
export function SelectableText({ className, ...props }: ComponentProps<"div">) {
	const pressedAt = useRef<{ x: number; y: number } | null>(null);
	return (
		<div
			{...props}
			className={cn("select-text", className)}
			onPointerDownCapture={(event) => {
				pressedAt.current = { x: event.clientX, y: event.clientY };
			}}
			onClickCapture={(event) => {
				const start = pressedAt.current;
				pressedAt.current = null;
				if (!start) return;
				const distance = Math.hypot(
					event.clientX - start.x,
					event.clientY - start.y,
				);
				if (distance < DRAG_DISTANCE) return;
				if (!window.getSelection()?.toString()) return;
				event.preventDefault();
				event.stopPropagation();
			}}
		/>
	);
}
