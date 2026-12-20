import { Trans } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { type ReactNode, useEffect, useRef } from "react";

interface ProposalFormProps {
	title: string;
	submitLabel: ReactNode;
	destructive?: boolean;
	error?: string | null;
	onSubmit: () => void;
	onCancel: () => void;
	children: ReactNode;
}

/** The frame of the small form under a proposal: what is asked, the fields, and how to send or leave it. */
export function ProposalForm({
	title,
	submitLabel,
	destructive = false,
	error,
	onSubmit,
	onCancel,
	children,
}: ProposalFormProps) {
	const formRef = useRef<HTMLFormElement>(null);
	// The button that opened the form is gone, and the keys need the focus inside the card.
	useEffect(() => {
		const form = formRef.current;
		if (form && !form.contains(document.activeElement)) form.focus();
	}, []);
	return (
		<form
			ref={formRef}
			tabIndex={-1}
			aria-label={title}
			className="flex max-w-[640px] flex-col gap-2.5 rounded-[10px] border border-border bg-muted/50 p-3 outline-none"
			onSubmit={(event) => {
				event.preventDefault();
				onSubmit();
			}}
		>
			<h4 className="m-0 text-[13.5px] font-semibold [text-wrap:pretty]">
				{title}
			</h4>
			{children}
			{error && (
				<p role="alert" className="m-0 text-[12.5px] text-destructive">
					{error}
				</p>
			)}
			<div className="flex flex-wrap items-center gap-2">
				<Button
					type="submit"
					size="sm"
					variant={destructive ? "destructive" : "default"}
				>
					{submitLabel}
				</Button>
				<Button
					type="button"
					size="sm"
					variant="ghost"
					className="text-muted-foreground"
					onClick={onCancel}
				>
					<Trans>Cancel</Trans>
				</Button>
			</div>
		</form>
	);
}
