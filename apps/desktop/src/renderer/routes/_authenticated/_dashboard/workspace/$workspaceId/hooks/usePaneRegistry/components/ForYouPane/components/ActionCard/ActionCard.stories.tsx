import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ForYouAction } from "renderer/routes/_authenticated/_dashboard/hooks/useForYouActions";
import { expect, fn, userEvent, within } from "storybook/test";
import {
	DONE_ACTION,
	MAIL_KEY_ACTION,
	NOW,
	PUBLISH_ACTION,
} from "../../fixtures";
import { ActionCard } from "./ActionCard";
import { DoneForm } from "./components/DoneForm";
import { RunCommandBlock } from "./components/RunCommandBlock";
import { SecretField } from "./components/SecretField";

const RELEASE_ACTION: ForYouAction = {
	...PUBLISH_ACTION,
	run: { label: "Publish to npm", command: "npm publish --access public" },
};

interface CardStoryProps {
	action: ForYouAction;
	started: boolean;
	onRun: () => void;
	onReadyNow: () => void;
	onDone: (note: string | undefined) => void;
	onCancel: (note: string | undefined) => void;
	onSaveSecret: (value: string, vault: string) => Promise<string | null>;
}

function CardStory({
	action,
	started,
	onRun,
	onReadyNow,
	onDone,
	onCancel,
	onSaveSecret,
}: CardStoryProps) {
	return (
		<ActionCard action={action} now={NOW}>
			{action.status === "open" && action.run && (
				<RunCommandBlock
					command={action.run.command}
					label={action.run.label}
					workspaceName="invoice-reminders"
					ownWorkspaceGone={false}
					choices={[]}
					pickedId={null}
					onPick={fn()}
					ready={action.ready}
					waitsFor={action.waitsFor ?? null}
					runResult={action.runResult ?? null}
					started={started}
					busy={false}
					onRun={onRun}
					onReadyNow={onReadyNow}
					onCopyLink={fn()}
					onOpenTerminal={fn()}
				/>
			)}
			{action.status === "open" && action.secret && (
				<SecretField
					label={action.secret.label}
					defaultVault="Solumdev"
					secretRef={action.secretRef ?? null}
					onSave={onSaveSecret}
				/>
			)}
			{action.status === "open" && (
				<DoneForm busy={false} onDone={onDone} onCancel={onCancel} />
			)}
		</ActionCard>
	);
}

const meta = {
	component: CardStory,
	decorators: [
		(Story) => (
			<div className="w-[460px] bg-background p-6">
				<Story />
			</div>
		),
	],
	args: {
		action: {
			...MAIL_KEY_ACTION,
			secret: undefined,
			run: {
				label: "Run in terminal",
				command: "bunx vercel env pull .env.local",
			},
		},
		started: false,
		onRun: fn(),
		onReadyNow: fn(),
		onDone: fn(),
		onCancel: fn(),
		onSaveSecret: fn(async () => null),
	},
} satisfies Meta<typeof CardStory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Open: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await userEvent.type(
			canvas.getByLabelText("Note for the session"),
			"  Used the billing account  ",
		);
		await userEvent.click(canvas.getByRole("button", { name: "Done" }));
		await expect(args.onDone).toHaveBeenCalledWith("Used the billing account");
	},
};

export const WaitsForRelease: Story = { args: { action: RELEASE_ACTION } };

export const CommandRunning: Story = { args: { started: true } };

export const FinishedWithoutError: Story = {
	args: {
		started: true,
		action: {
			...MAIL_KEY_ACTION,
			secret: undefined,
			run: {
				label: "Run in terminal",
				command: "bunx vercel env pull .env.local",
			},
			runResult: { exitCode: 0, at: NOW },
		},
	},
};

export const StoppedWithError: Story = {
	args: {
		started: true,
		action: {
			...MAIL_KEY_ACTION,
			secret: undefined,
			run: {
				label: "Run in terminal",
				command: "bunx vercel env pull .env.local",
			},
			runResult: { exitCode: 1, at: NOW },
		},
	},
};

export const WithSecretField: Story = {
	args: {
		action: {
			...MAIL_KEY_ACTION,
			secret: { label: "API key", item: "Mail provider", field: "credential" },
		},
	},
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		const field = canvas.getByLabelText("API key");
		await userEvent.type(field, "sk-test-123");
		await userEvent.click(
			canvas.getByRole("button", { name: "Save in 1Password" }),
		);
		await expect(args.onSaveSecret).toHaveBeenCalledWith(
			"sk-test-123",
			"Solumdev",
		);
		await expect(field).toHaveValue("");
	},
};

export const SecretSaved: Story = {
	args: {
		action: {
			...MAIL_KEY_ACTION,
			secret: { label: "API key", item: "Mail provider", field: "credential" },
			secretRef: "op://Solumdev/Mail provider/credential",
		},
	},
};

export const Closed: Story = {
	args: { action: { ...DONE_ACTION, delivered: false } },
};
