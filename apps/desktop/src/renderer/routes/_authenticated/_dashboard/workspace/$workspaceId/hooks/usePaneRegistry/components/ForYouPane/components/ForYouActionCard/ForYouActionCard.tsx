import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { Button } from "@superset/ui/button";
import { Input } from "@superset/ui/input";
import { toast } from "@superset/ui/sonner";
import { type ReactNode, useState } from "react";
import { LuCheck, LuExternalLink } from "react-icons/lu";
import { useCopyToClipboard } from "renderer/hooks/useCopyToClipboard";
import { electronTrpc } from "renderer/lib/electron-trpc";
import type { ForYouAction } from "renderer/routes/_authenticated/_dashboard/hooks/useForYouActions";
import {
	type StartedRun,
	useRunActionCommand,
} from "../../hooks/useRunActionCommand";
import type { RunWorkspaceChoice } from "../../utils/chooseRunWorkspace";
import { ActionCard, actionCardId } from "../ActionCard";
import { DoneForm } from "../ActionCard/components/DoneForm";
import { RunCommandBlock } from "../ActionCard/components/RunCommandBlock";
import { SecretField } from "../ActionCard/components/SecretField";
import { WaitingRow } from "../WaitingRow";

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
	/** Where it comes from; with it the action shows as a compact row instead of a card. */
	meta?: ReactNode;
}

/** An action card, or a row when `meta` is given, with its controls: run, key, done. */
export function ForYouActionCard({
	action,
	now,
	runWorkspace,
	mutations,
	meta,
}: ForYouActionCardProps) {
	const { t } = useLingui();
	const openUrl = electronTrpc.external.openUrl.useMutation();
	const [note, setNote] = useState<string | null>(null);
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
	const finish = (
		work: (input: { id: string; note?: string }) => Promise<unknown>,
	) => attempt(() => work({ id: action.id, note: note?.trim() || undefined }));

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

	const source = action.source;
	const waiting = !action.ready;
	const minutes = action.minutes;
	return (
		<WaitingRow
			id={actionCardId(action.id)}
			title={action.title}
			why={action.why}
			meta={
				<>
					{meta}
					{waiting && (
						<span className="rounded border border-border px-1.5 text-[10.5px] font-semibold uppercase tracking-wide">
							<Trans>Later</Trans>
						</span>
					)}
					{minutes !== null && minutes !== undefined && (
						<span>
							{t({
								message: plural(minutes, {
									one: "# minute",
									other: "# minutes",
								}),
							})}
						</span>
					)}
				</>
			}
			side={
				<>
					<Button
						size="xs"
						disabled={busy}
						onClick={() => void finish(mutations.complete)}
					>
						<LuCheck />
						<Trans>Done</Trans>
					</Button>
					{source && (
						<Button
							size="xs"
							variant="outline"
							onClick={() => openUrl.mutate(source.url)}
						>
							<LuExternalLink />
							{source.label}
						</Button>
					)}
					<Button
						size="xs"
						variant="ghost"
						className="text-muted-foreground"
						aria-expanded={note !== null}
						onClick={() => setNote((current) => (current === null ? "" : null))}
					>
						<Trans>Add a note</Trans>
					</Button>
					<Button
						size="xs"
						variant="ghost"
						className="text-muted-foreground"
						disabled={busy}
						onClick={() => void finish(mutations.cancel)}
					>
						<Trans>No longer needed</Trans>
					</Button>
				</>
			}
			below={
				runBlock || secretField || note !== null || action.steps?.length ? (
					<div className="flex flex-col gap-2">
						{action.steps && action.steps.length > 0 && (
							<ol className="m-0 flex list-decimal flex-col gap-0.5 pl-5 text-xs">
								{action.steps.map((step) => (
									<li key={step}>{step}</li>
								))}
							</ol>
						)}
						{runBlock}
						{secretField}
						{note !== null && (
							<Input
								value={note}
								onChange={(event) => setNote(event.target.value)}
								placeholder={t({ message: "Note for the session (optional)" })}
								aria-label={t({ message: "Note for the session" })}
								className="h-7 max-w-xl text-xs"
							/>
						)}
					</div>
				) : undefined
			}
		/>
	);
}
