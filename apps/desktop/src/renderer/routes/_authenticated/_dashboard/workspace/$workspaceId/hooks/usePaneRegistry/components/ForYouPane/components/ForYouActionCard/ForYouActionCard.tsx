import { useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { toast } from "@superset/ui/sonner";
import { type ReactNode, useState } from "react";
import { useCopyToClipboard } from "renderer/hooks/useCopyToClipboard";
import { electronTrpc } from "renderer/lib/electron-trpc";
import type { ForYouAction } from "renderer/routes/_authenticated/_dashboard/hooks/useForYouActions";
import {
	type StartedRun,
	useRunActionCommand,
} from "../../hooks/useRunActionCommand";
import type { RunWorkspaceChoice } from "../../utils/chooseRunWorkspace";
import { ActionCard } from "../ActionCard";
import { DoneForm } from "../ActionCard/components/DoneForm";
import { RunCommandBlock } from "../ActionCard/components/RunCommandBlock";
import { SecretField } from "../ActionCard/components/SecretField";
import { ActionRow } from "../ActionRow";

export const DEFAULT_SECRET_VAULT = "Solumdev";

export interface ActionMutations {
	ready: (id: string) => Promise<unknown>;
	complete: (input: { id: string; note?: string }) => Promise<unknown>;
	cancel: (input: { id: string; note?: string }) => Promise<unknown>;
	storeSecret: (input: {
		id: string;
		value: string;
		vault: string;
	}) => Promise<{ secretRef: string }>;
	refresh: () => void;
}

interface ForYouActionCardProps {
	action: ForYouAction;
	now: number;
	runWorkspace: RunWorkspaceChoice;
	mutations: ActionMutations;
	/** Where it comes from; with it the action shows as a row that opens instead of a card. */
	meta?: ReactNode;
	/** The session's tab chip, for the closed row. */
	chip?: ReactNode;
	open?: boolean;
	/** Absent in a plan, where the row stays open. */
	onToggle?: () => void;
	onOpenSession?: () => void;
}

/** An action card, or a row when `meta` is given, with its controls: run, key, done. */
export function ForYouActionCard({
	action,
	now,
	runWorkspace,
	mutations,
	meta,
	chip,
	open = true,
	onToggle,
	onOpenSession,
}: ForYouActionCardProps) {
	const { t } = useLingui();
	const openUrl = electronTrpc.external.openUrl.useMutation();
	const { run, lastLink, openTerminal } = useRunActionCommand();
	const { copyToClipboard } = useCopyToClipboard();
	const [started, setStarted] = useState<StartedRun | null>(null);
	const [busy, setBusy] = useState(false);
	const [pickedId, setPickedId] = useState<string | null>(null);
	const target =
		runWorkspace.own ??
		runWorkspace.choices.find((workspace) => workspace.id === pickedId) ??
		null;

	const attempt = async (work: () => Promise<unknown>) => {
		setBusy(true);
		try {
			await work();
			mutations.refresh();
		} catch (error) {
			toast.error(errorMessage(error));
		} finally {
			setBusy(false);
		}
	};

	if (action.status !== "open") return <ActionCard action={action} now={now} />;

	const row = meta !== undefined;
	const runBlock = action.run && (
		<RunCommandBlock
			command={action.run.command}
			label={action.run.label}
			workspaceName={target?.name ?? null}
			ownWorkspaceGone={runWorkspace.own === null}
			choices={runWorkspace.choices}
			pickedId={target?.id ?? null}
			onPick={setPickedId}
			ready={action.ready}
			waitsFor={action.waitsFor ?? null}
			runResult={action.runResult ?? null}
			started={started !== null}
			busy={busy}
			onRun={() =>
				attempt(async () => {
					if (!target) return;
					setStarted(await run(action, target.id));
				})
			}
			onReadyNow={() => attempt(() => mutations.ready(action.id))}
			onCopyLink={() =>
				attempt(async () => {
					if (!started) return;
					const link = await lastLink(started);
					if (!link) {
						toast.info(t({ message: "No link in the terminal yet" }));
						return;
					}
					await copyToClipboard(link);
					toast.success(t({ message: "Link copied" }));
				})
			}
			onOpenTerminal={() => {
				if (started) void openTerminal(started);
			}}
		/>
	);
	const secretField = action.secret && (
		<SecretField
			compact={row}
			label={action.secret.label}
			defaultVault={DEFAULT_SECRET_VAULT}
			secretRef={action.secretRef ?? null}
			onSave={async (value, vault) => {
				try {
					await mutations.storeSecret({ id: action.id, value, vault });
					mutations.refresh();
					return null;
				} catch (error) {
					return errorMessage(error).split(value).join("•••");
				}
			}}
		/>
	);
	if (!row) {
		return (
			<ActionCard action={action} now={now}>
				{runBlock}
				{secretField}
				<DoneForm
					busy={busy}
					onDone={(text) =>
						attempt(() => mutations.complete({ id: action.id, note: text }))
					}
					onCancel={(text) =>
						attempt(() => mutations.cancel({ id: action.id, note: text }))
					}
				/>
			</ActionCard>
		);
	}

	return (
		<ActionRow
			action={action}
			now={now}
			meta={meta}
			chip={chip}
			open={open}
			onToggle={onToggle}
			busy={busy}
			onDone={(note) =>
				void attempt(() => mutations.complete({ id: action.id, note }))
			}
			onCancel={(note) =>
				void attempt(() => mutations.cancel({ id: action.id, note }))
			}
			onReadyNow={() => void attempt(() => mutations.ready(action.id))}
			onOpenSource={(url) => openUrl.mutate(url)}
			onOpenSession={onOpenSession}
		>
			{runBlock}
			{secretField}
		</ActionRow>
	);
}
