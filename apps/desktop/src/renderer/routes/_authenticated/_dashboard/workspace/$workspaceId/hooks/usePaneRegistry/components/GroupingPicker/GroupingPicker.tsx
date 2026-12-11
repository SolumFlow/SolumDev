import { Trans } from "@lingui/react/macro";
import { ToggleGroup, ToggleGroupItem } from "@superset/ui/toggle-group";
import { useId } from "react";

interface GroupingPickerProps<T extends string> {
	value: T;
	options: { value: T; label: string }[];
	onChange: (value: T) => void;
}

/** "Group: by status | none" above a list. */
export function GroupingPicker<T extends string>({
	value,
	options,
	onChange,
}: GroupingPickerProps<T>) {
	const labelId = useId();
	return (
		<div className="flex items-center gap-2 text-xs text-muted-foreground">
			<span id={labelId}>
				<Trans>Group</Trans>
			</span>
			<ToggleGroup
				type="single"
				size="sm"
				variant="outline"
				aria-labelledby={labelId}
				value={value}
				onValueChange={(next) => {
					const option = options.find((item) => item.value === next);
					if (option) onChange(option.value);
				}}
			>
				{options.map((option) => (
					<ToggleGroupItem
						key={option.value}
						value={option.value}
						className="h-7 px-2.5 text-xs"
					>
						{option.label}
					</ToggleGroupItem>
				))}
			</ToggleGroup>
		</div>
	);
}
