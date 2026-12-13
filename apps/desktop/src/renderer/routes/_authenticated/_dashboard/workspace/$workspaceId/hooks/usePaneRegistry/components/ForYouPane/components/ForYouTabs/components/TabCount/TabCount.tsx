/** The round number beside a tab label. */
export function TabCount({ value }: { value: number }) {
	return (
		<span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-border px-1.5 text-[11px] font-bold tabular-nums text-muted-foreground">
			{value}
		</span>
	);
}
