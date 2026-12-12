/** Fixed column widths, the same in the header and in every group card. */
export function PlanTableColumns() {
	return (
		<colgroup>
			<col className="w-[38%]" />
			<col className="w-[192px]" />
			<col className="hidden w-[96px] @[640px]:table-column" />
			<col className="hidden w-[120px] @[640px]:table-column" />
			<col />
			<col className="hidden w-[120px] @[640px]:table-column" />
			<col className="hidden w-10 @[640px]:table-column" />
		</colgroup>
	);
}
