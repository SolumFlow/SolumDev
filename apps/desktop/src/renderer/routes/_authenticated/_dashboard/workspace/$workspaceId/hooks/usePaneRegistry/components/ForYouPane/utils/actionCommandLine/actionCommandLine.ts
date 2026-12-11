/**
 * The command as the terminal gets it: the action's own command, then one
 * line that reports its exit code back to the action. The terminal's own exit
 * code says nothing, because the shell stays open.
 */
export function actionCommandLine(command: string, actionId: string): string {
	return `${command.trim()}; paradev actions ran ${actionId} --exit $?`;
}
