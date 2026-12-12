import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@superset/ui/toggle-group";
import {
	LuCircleCheck,
	LuCircleX,
	LuCopy,
	LuPlay,
	LuTerminal,
} from "react-icons/lu";

interface RunCommandBlockProps {
	command: string;
	label: string | null;
	/** Where the command runs; null until there is one. */
	workspaceName: string | null;
	/** The workspace that made the action is gone: the user picks where it runs. */
	ownWorkspaceGone: boolean;
	choices: { id: string; name: string }[];
	pickedId: string | null;
	onPick: (id: string) => void;
	/** False while the action waits for a release or another event. */
	ready: boolean;
	waitsFor: string | null;
	runResult: { exitCode: number } | null;
	/** True once this card started the command in a terminal. */
	started: boolean;
	busy: boolean;
	onRun: () => void;
	onReadyNow: () => void;
	onCopyLink: () => void;
	onOpenTerminal: () => void;
}

/** The command, shown in full before the button that runs it. */
export function RunCommandBlock({
	command,
	label,
	workspaceName,
	ownWorkspaceGone,
	choices,
	pickedId,
	onPick,
	ready,
	waitsFor,
	runResult,
	started,
	busy,
	onRun,
	onReadyNow,
	onCopyLink,
	onOpenTerminal,
}: RunCommandBlockProps) {
	const { t } = useLingui();
	return (
		<div className="flex flex-col gap-2 rounded-lg border border-border bg-muted/40 p-2.5">
			<pre className="m-0 overflow-x-auto whitespace-pre-wrap break-all font-mono text-[11.5px] leading-relaxed">
				{command}
			</pre>
			<p className="m-0 text-[11.5px] text-muted-foreground">
				{workspaceName
					? t({
							message: `Runs in a new terminal tab in ${workspaceName}. One line after it reports the outcome here.`,
						})
					: ownWorkspaceGone && choices.length > 0
						? t({
								message:
									"The workspace that asked for this is gone. Choose where it runs.",
							})
						: t({
								message: "No workspace of this project is open to run it in.",
							})}
			</p>
			{ownWorkspaceGone && choices.length > 0 && (
				<ToggleGroup
					type="single"
					value={pickedId ?? ""}
					onValueChange={(value) => {
						if (value) onPick(value);
					}}
					aria-label={t({ message: "Where it runs" })}
					className="flex flex-wrap justify-start gap-1.5"
				>
					{choices.map((choice) => (
						<ToggleGroupItem
							key={choice.id}
							value={choice.id}
							className="h-auto rounded-full border border-border px-2.5 py-0.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground data-[state=on]:border-primary data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
						>
							{choice.name}
						</ToggleGroupItem>
					))}
				</ToggleGroup>
			)}
			{runResult && (
				<output
					className={
						runResult.exitCode === 0
							? "flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400"
							: "flex items-center gap-1.5 text-xs font-medium text-destructive"
					}
				>
					{runResult.exitCode === 0 ? (
						<>
							<LuCircleCheck className="size-3.5" />
							<Trans>Finished without an error</Trans>
						</>
					) : (
						<>
							<LuCircleX className="size-3.5" />
							<Trans>Stopped with error {runResult.exitCode}</Trans>
						</>
					)}
				</output>
			)}
			<div className="flex flex-wrap items-center gap-2">
				{ready ? (
					<Button size="sm" onClick={onRun} disabled={busy || !workspaceName}>
						<LuPlay className="size-3.5" />
						{label ?? t({ message: "Run in terminal" })}
					</Button>
				) : (
					<>
						<span className="text-xs text-muted-foreground">
							{!waitsFor || waitsFor === "release"
								? t({ message: "Can only be done after the release" })
								: t({ message: `Waits for: ${waitsFor}` })}
						</span>
						<Button
							size="sm"
							variant="outline"
							onClick={onReadyNow}
							disabled={busy}
						>
							<Trans>It can be done now</Trans>
						</Button>
					</>
				)}
				{started && (
					<>
						<Button size="sm" variant="ghost" onClick={onCopyLink}>
							<LuCopy className="size-3.5" />
							<Trans>Copy link</Trans>
						</Button>
						<Button size="sm" variant="ghost" onClick={onOpenTerminal}>
							<LuTerminal className="size-3.5" />
							<Trans>Open terminal</Trans>
						</Button>
					</>
				)}
			</div>
		</div>
	);
}
