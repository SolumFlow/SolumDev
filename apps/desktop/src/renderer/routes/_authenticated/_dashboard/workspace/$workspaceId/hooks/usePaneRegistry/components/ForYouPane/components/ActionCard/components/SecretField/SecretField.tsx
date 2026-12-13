import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { Input } from "@superset/ui/input";
import { type FormEvent, useId, useState } from "react";
import { LuKeyRound } from "react-icons/lu";

interface SecretFieldProps {
	label: string;
	defaultVault: string;
	/** The `op://` reference once saved. */
	secretRef: string | null;
	/** Resolves with an error message, or null when saved. */
	onSave: (value: string, vault: string) => Promise<string | null>;
	/** One line under an action row instead of a boxed form. */
	compact?: boolean;
}

/** Sends a key to 1Password; the session only ever gets the reference. */
export function SecretField({
	label,
	defaultVault,
	secretRef,
	onSave,
	compact = false,
}: SecretFieldProps) {
	const { t } = useLingui();
	const valueId = useId();
	const vaultId = useId();
	const [value, setValue] = useState("");
	const [vault, setVault] = useState(defaultVault);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);

	if (secretRef) {
		return (
			<p className="m-0 flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400">
				<LuKeyRound className="size-3.5" />
				<Trans>Saved in 1Password as</Trans>
				<code className="font-mono">{secretRef}</code>
			</p>
		);
	}

	const submit = async (event: FormEvent) => {
		event.preventDefault();
		if (!value || saving) return;
		setSaving(true);
		const failure = await onSave(value, vault.trim() || defaultVault);
		setValue("");
		setSaving(false);
		setError(failure);
	};

	if (compact) {
		return (
			<form onSubmit={submit} className="flex flex-col gap-1.5">
				<div className="flex flex-wrap items-center gap-2">
					<Input
						id={valueId}
						type="password"
						autoComplete="off"
						spellCheck={false}
						value={value}
						onChange={(event) => setValue(event.target.value)}
						placeholder={t({ message: "Paste the key" })}
						aria-label={label}
						className="h-7 w-72 max-w-full font-mono text-xs"
					/>
					<Input
						id={vaultId}
						value={vault}
						onChange={(event) => setVault(event.target.value)}
						aria-label={t({ message: "Vault" })}
						className="h-7 w-28 text-xs"
					/>
					<Button type="submit" size="xs" disabled={!value || saving}>
						<LuKeyRound />
						<Trans>Save in 1Password</Trans>
					</Button>
				</div>
				{error && (
					<p role="alert" className="m-0 text-xs text-destructive">
						{error}
					</p>
				)}
			</form>
		);
	}

	return (
		<form
			onSubmit={submit}
			className="flex flex-col gap-2 rounded-lg border border-border p-2.5"
		>
			<label htmlFor={valueId} className="text-xs font-medium">
				{label}
			</label>
			<Input
				id={valueId}
				type="password"
				autoComplete="off"
				spellCheck={false}
				value={value}
				onChange={(event) => setValue(event.target.value)}
				placeholder={t({ message: "Paste the key" })}
				className="h-8 font-mono text-xs"
			/>
			<div className="flex flex-wrap items-center gap-2">
				<label
					htmlFor={vaultId}
					className="text-[11.5px] text-muted-foreground"
				>
					<Trans>Vault</Trans>
				</label>
				<Input
					id={vaultId}
					value={vault}
					onChange={(event) => setVault(event.target.value)}
					className="h-7 w-36 text-xs"
				/>
				<Button
					type="submit"
					size="sm"
					disabled={!value || saving}
					className="ml-auto"
				>
					<LuKeyRound className="size-3.5" />
					<Trans>Save in 1Password</Trans>
				</Button>
			</div>
			<p className="m-0 text-[11px] text-muted-foreground">
				<Trans>
					The key goes straight to 1Password. The session only gets an op://
					reference.
				</Trans>
			</p>
			{error && (
				<p role="alert" className="m-0 text-xs text-destructive">
					{error}
				</p>
			)}
		</form>
	);
}
