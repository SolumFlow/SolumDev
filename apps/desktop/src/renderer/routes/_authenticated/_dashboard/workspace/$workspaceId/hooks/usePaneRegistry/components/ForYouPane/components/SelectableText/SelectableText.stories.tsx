import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fireEvent, fn, within } from "storybook/test";
import { AnswerOption } from "../QuestionRow/components/AnswerOption";
import { SelectableText } from "./SelectableText";

const onPick = fn();

const meta = {
	component: SelectableText,
	args: {
		className: "w-[420px] space-y-2 p-4 text-[13px]",
		children: (
			<>
				<p>Is the new version of the settings good to build?</p>
				<AnswerOption
					badge="1"
					label="Build it"
					description="The session starts with the first screen."
					onPick={onPick}
				/>
			</>
		),
	},
	beforeEach: () => {
		onPick.mockClear();
		window.getSelection()?.removeAllRanges();
	},
} satisfies Meta<typeof SelectableText>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SelectingAnAnswerDoesNotPickIt: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const answer = canvas.getByRole("button", { name: /Build it/ });
		await expect(getComputedStyle(answer).userSelect).toBe("text");

		fireEvent.pointerDown(answer, { clientX: 40, clientY: 60 });
		window
			.getSelection()
			?.selectAllChildren(canvas.getByText(/^The session starts/));
		fireEvent.click(answer, { clientX: 180, clientY: 60 });
		await expect(onPick).not.toHaveBeenCalled();

		fireEvent.pointerDown(answer, { clientX: 40, clientY: 60 });
		fireEvent.click(answer, { clientX: 40, clientY: 60 });
		await expect(onPick).toHaveBeenCalledOnce();
	},
};
