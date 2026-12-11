import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { Textarea } from "@superset/ui/textarea";
import { useId, useState } from "react";
import { LuCheck } from "react-icons/lu";

interface DoneFormProps {
	busy: boolean;
	onDone: (note: string | undefined) => void;
	onCancel: (note: string | undefined) => void;
}

/** Done with an optional note for the session, or no longer needed. */
export function DoneForm({ busy, onDone, onCancel }: DoneFormProps) {
	const { t } = useLingui();
	const noteId = useId();
	const [note, setNote] = useState("");
	const trimmed = note.trim() || undefined;
	return (
		<div className="flex flex-col gap-2">
			<label htmlFor={noteId} className="sr-only">
				<Trans>Note for the session</Trans>
			</label>
			<Textarea
				id={noteId}
				value={note}
				onChange={(event) => setNote(event.target.value)}
				placeholder={t({ message: "Note for the session (optional)" })}
				rows={2}
				className="min-h-0 resize-none text-xs"
			/>
			<div className="flex items-center gap-2">
				<Button size="sm" onClick={() => onDone(trimmed)} disabled={busy}>
					<LuCheck className="size-3.5" />
					<Trans>Done</Trans>
				</Button>
				<Button
					size="sm"
					variant="ghost"
					onClick={() => onCancel(trimmed)}
					disabled={busy}
				>
					<Trans>No longer needed</Trans>
				</Button>
			</div>
		</div>
	);
}
