import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import {
	MAIL_KEY_ACTION,
	MAIL_SECRET_ACTION,
	NOW,
	PUBLISH_ACTION,
} from "../../fixtures";
import { SecretField } from "../ActionCard/components/SecretField";
import { ActionRow } from "./ActionRow";

function dayFromNow(days: number): string {
	const date = new Date(NOW);
	date.setDate(date.getDate() + days);
	const two = (value: number) => String(value).padStart(2, "0");
	return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

const meta = {
	component: ActionRow,
	decorators: [
		(Story) => (
			<div className="@container w-[900px] overflow-hidden rounded-xl border bg-card text-[13px]">
				<Story />
			</div>
		),
	],
	args: {
		action: MAIL_KEY_ACTION,
		now: NOW,
		meta: <span>invoice-reminders · phase 5 · 11:05</span>,
		open: true,
		onToggle: fn(),
		busy: false,
		onDone: fn(),
		onCancel: fn(),
		onReadyNow: fn(),
		onOpenSource: fn(),
	},
} satisfies Meta<typeof ActionRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ChoreWithSteps: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: "Add a note" }));
		await userEvent.type(
			canvas.getByLabelText("Note for the session"),
			"Key is named reminders",
		);
		await userEvent.click(canvas.getByRole("button", { name: "Done" }));
		await expect(args.onDone).toHaveBeenCalledWith("Key is named reminders");
	},
};

export const PasteAKey: Story = {
	args: {
		action: MAIL_SECRET_ACTION,
		children: (
			<SecretField
				compact
				label="Sending key"
				defaultVault="Solumdev"
				secretRef={null}
				onSave={async () => null}
			/>
		),
	},
};

export const ComesLater: Story = {
	args: { action: PUBLISH_ACTION },
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(canvas.queryByRole("button", { name: "Done" })).toBeNull();
		await userEvent.click(
			canvas.getByRole("button", { name: "It can be done now" }),
		);
		await expect(args.onReadyNow).toHaveBeenCalled();
	},
};

export const Closed: Story = {
	args: { open: false, chip: <span>invoice-reminders</span> },
	play: async ({ canvasElement }) => {
		const head = within(canvasElement).getByRole("button", {
			name: /Create an API key at the mail provider/,
		});
		await expect(head).toHaveAttribute("aria-expanded", "false");
		await expect(head).toHaveTextContent("2 days ago");
	},
};

export const DueSoon: Story = {
	args: { action: { ...MAIL_KEY_ACTION, due: dayFromNow(1) }, open: false },
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByText("due tomorrow")).toBeVisible();
	},
};

export const Late: Story = {
	args: { action: { ...MAIL_KEY_ACTION, due: dayFromNow(-2) }, open: false },
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByText("2 days late")).toBeVisible();
	},
};

export const GoToTheSession: Story = {
	args: { onOpenSession: fn() },
	play: async ({ canvasElement, args }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Go to the session" }),
		);
		await expect(args.onOpenSession).toHaveBeenCalled();
	},
};
