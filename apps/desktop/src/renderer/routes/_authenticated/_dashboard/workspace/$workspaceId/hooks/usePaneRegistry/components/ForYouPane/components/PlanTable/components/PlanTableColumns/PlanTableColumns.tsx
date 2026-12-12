/** Fixed column widths, the same in the header and in every group card. */
export function PlanTableColumns() {
	return (
		<colgroup>
			<col />
			<col className="w-[40%] @[400px]:w-[164px] @[800px]:w-[192px]" />
			<col className="hidden w-[96px] @[800px]:table-column" />
			<col className="hidden w-[120px] @[800px]:table-column" />
			<col className="hidden w-[38%] @[400px]:table-column @[800px]:w-auto" />
			<col className="hidden w-[120px] @[800px]:table-column" />
			<col className="hidden w-10 @[800px]:table-column" />
		</colgroup>
	);
}
