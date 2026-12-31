#!/bin/bash
{{MARKER}}
# Asks a Claude session once per turn to report its state when this
# terminal's progress file did not change since the turn began.
SUPERSET_TERMINAL_ID="${SUPERSET_TERMINAL_ID:-${PARADEV_TERMINAL_ID:-}}"

INPUT=$(cat)

[ -n "$SUPERSET_TERMINAL_ID" ] || exit 0
case "$SUPERSET_PROGRESS_REMINDER" in
  0|off|OFF|false|FALSE|no|NO) exit 0 ;;
esac

TERMINAL_KEY=$(printf '%s' "$SUPERSET_TERMINAL_ID" | tr -cd '[:alnum:]-')
[ -n "$TERMINAL_KEY" ] || exit 0

GIT_DIR=$(git rev-parse --absolute-git-dir 2>/dev/null) || exit 0
PROGRESS_FILE="$GIT_DIR/paradev/session-$TERMINAL_KEY.json"

STATE_DIR="${SUPERSET_PROGRESS_REMINDER_STATE_DIR:-${TMPDIR:-/tmp}/superset-progress-reminder}"
TURN_FILE="$STATE_DIR/$TERMINAL_KEY"
mkdir -p "$STATE_DIR" 2>/dev/null || exit 0

remind=0
if [ -f "$PROGRESS_FILE" ] && [ -f "$TURN_FILE" ] && [ ! "$PROGRESS_FILE" -nt "$TURN_FILE" ]; then
  remind=1
fi
# The next turn begins now, also after a reminder, so its own report is measured from here.
touch "$TURN_FILE" 2>/dev/null
printf '%s' "$INPUT" | grep -qE '"stop_hook_active"[[:space:]]*:[[:space:]]*true' && exit 0
[ "$remind" = 1 ] || exit 0

REASON='Before you stop: this terminal has not reported its state since this turn began. Run `paradev progress report` with --plan, --phase n/total and --state (working, fixing, waiting-for-check, waiting-for-merge, waiting-for-voorman, waiting-for-you or done); when it waits on something, add --ref-kind and --ref (and --repo for a PR). If nothing changed, report the same state again. Ask the user a question with AskUserQuestion, with the header Mock-up when it is about a mock-up, and put a task for the user in `paradev actions add`, not in the chat.'

printf '{"decision":"block","reason":"%s"}\n' \
  "$(printf '%s' "$REASON" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g')"
exit 0
