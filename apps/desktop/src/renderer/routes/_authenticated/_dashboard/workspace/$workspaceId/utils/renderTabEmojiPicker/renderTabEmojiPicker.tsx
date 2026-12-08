import type { WorkspaceProps } from "@superset/panes";
import { EmojiPicker } from "renderer/components/EmojiPicker";
import type { PaneViewerData } from "../../types";

export const renderTabEmojiPicker: NonNullable<
	WorkspaceProps<PaneViewerData>["renderTabEmojiPicker"]
> = ({ onPick }) => (
	<EmojiPicker
		onPick={({ character }) => {
			if (character) onPick(character);
		}}
	/>
);
