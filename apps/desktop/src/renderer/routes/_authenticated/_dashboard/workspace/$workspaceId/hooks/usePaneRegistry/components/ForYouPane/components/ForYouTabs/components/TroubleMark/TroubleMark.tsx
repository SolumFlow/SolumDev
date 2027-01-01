/** A red mark beside a tab label: something in that tab is wrong. */
export function TroubleMark({ label }: { label: string }) {
	return (
		<span
			role="img"
			aria-label={label}
			className="flex size-4 items-center justify-center rounded-full bg-red-600 text-[10px] font-bold leading-none text-white"
		>
			!
		</span>
	);
}
