/** Claude Code puts its state before the title: ✳ when idle, a turning ◐ ◑ while it works. The pane header already shows that state. */
const AGENT_STATE_MARKS = ["✳", "◐", "◑", "◒", "◓"];

function withoutAgentStateMark(title: string): string {
	for (const mark of AGENT_STATE_MARKS) {
		if (title === mark) return "";
		if (title.startsWith(`${mark} `)) return title.slice(mark.length).trim();
	}
	return title;
}

export function getTerminalName({
	runtimeTitle,
	customTitle,
}: {
	runtimeTitle?: string | null;
	customTitle?: string | null;
}): string | undefined {
	const liveTitle = runtimeTitle?.trim();
	return (
		(liveTitle && withoutAgentStateMark(liveTitle)) ||
		customTitle?.trim() ||
		undefined
	);
}
