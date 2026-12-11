/** Fixed column widths, the same in the header and in every group card. */
export function PlanTableColumns() {
	return (
		<colgroup>
			<col />
			<col className="w-[132px]" />
			<col className="hidden w-[96px] @[640px]:table-column" />
			<col className="hidden w-[150px] @[640px]:table-column" />
			<col className="w-[38%]" />
			<col className="hidden w-[104px] @[640px]:table-column" />
			<col className="hidden w-10 @[640px]:table-column" />
		</colgroup>
	);
}
