#!/bin/bash
{{MARKER}}
# Tells the host about a mock-up question of a Claude session. While the
# question is open it waits for an answer from the app and gives it to Claude.
# It must never disturb the session: any doubt ends it without output.
SUPERSET_TERMINAL_ID="${SUPERSET_TERMINAL_ID:-${PARADEV_TERMINAL_ID:-}}"
SUPERSET_HOME_DIR="${SUPERSET_HOME_DIR:-${PARADEV_HOME_DIR:-}}"
SUPERSET_HOST_AGENT_HOOK_URL="${SUPERSET_HOST_AGENT_HOOK_URL:-${PARADEV_HOST_AGENT_HOOK_URL:-}}"
[ -n "$SUPERSET_TERMINAL_ID" ] && [ -n "$SUPERSET_ACCOUNT_ATTRIBUTION_TOKEN" ] || exit 0

# Another agent can replay Claude's hook config; its questions are not Claude windows.
[ "${SUPERSET_AGENT_ID:-claude}" = "claude" ] || exit 0
if [ -z "$SUPERSET_AGENT_ID" ] && [ -n "$CURSOR_AGENT$CURSOR_CLI$CURSOR_VERSION" ]; then
  exit 0
fi

LC_ALL=C
INPUT=$(cat)
# The host decides what a mock-up question is; this only skips the rest early.
printf '%s' "$INPUT" | grep -qiE '"header"[[:space:]]*:[[:space:]]*"[^"]{0,8}mock[^"]{0,8}up' || exit 0

# Claude writes the hook's own fields before tool_input, and agent_id only in a subagent.
OWN_FIELDS="${INPUT%%\"tool_input\"*}"
case "$OWN_FIELDS" in *'"agent_id"'*) exit 0 ;; esac
EVENT_PATTERN='"hook_event_name"[[:space:]]*:[[:space:]]*"([A-Za-z]+)"'
[[ $OWN_FIELDS =~ $EVENT_PATTERN ]] || exit 0
EVENT="${BASH_REMATCH[1]}"

RETRY_SECONDS="${SUPERSET_MOCK_UP_RETRY_SECONDS:-5}"
RETRY_LIMIT="${SUPERSET_MOCK_UP_RETRY_LIMIT:-360}"
# Claude stops a hook after a day, which looks the same as the user closing the
# window. Before that the hook stops by itself and leaves the window alone.
MAX_SECONDS="${SUPERSET_MOCK_UP_MAX_SECONDS:-85800}"
CURL_BIN=/usr/bin/curl
[ -x "$CURL_BIN" ] || CURL_BIN=$(command -v curl)
[ -n "$CURL_BIN" ] || exit 0

WORK_DIR=$(mktemp -d "${TMPDIR:-/tmp}/superset-mock-up.XXXXXX") || exit 0
CHILD_PID=""
HOST=""
trap 'rm -rf "$WORK_DIR"' EXIT

# Files, not arguments: other users can read the arguments of a process.
printf '%s' "$INPUT" > "$WORK_DIR/input"
printf '%s\n' \
  "Content-Type: application/json" \
  "Expect:" \
  "X-Superset-Terminal-Id: $SUPERSET_TERMINAL_ID" \
  "X-Superset-Attribution-Token: $SUPERSET_ACCOUNT_ATTRIBUTION_TOKEN" \
  > "$WORK_DIR/headers"

# bash runs a trap only between commands, so every slow command runs beside it.
run_beside() {
  "$@" &
  CHILD_PID=$!
  wait "$CHILD_PID"
  CHILD_PID=""
}

request() {
  : > "$WORK_DIR/status"
  run_beside "$CURL_BIN" -s -o "$WORK_DIR/output" -w '%{http_code}' \
    --connect-timeout 2 --max-time 40 \
    -H "@$WORK_DIR/headers" --data-binary "@$WORK_DIR/input" \
    --url "$1/hooks/mock-up-question/$2" > "$WORK_DIR/status" 2>/dev/null
  STATUS=$(cat "$WORK_DIR/status")
}

# Another program can have the port of a host that stopped.
is_our_answer() {
  grep -qE '^\{"(id|hookSpecificOutput)":' "$WORK_DIR/output" 2>/dev/null
}

# The address in the environment dies with the host that made the terminal;
# each host writes its current one in its manifest.
host_addresses() {
  printf '%s\n' "${SUPERSET_HOST_AGENT_HOOK_URL%/trpc/notifications.hook}"
  for MANIFEST in "${SUPERSET_HOME_DIR:-$HOME/{{APP_HOME_DIR_NAME}}}"/host/*/manifest.json; do
    [ -f "$MANIFEST" ] || continue
    printf '%s\n' "$(sed -n 's/.*"endpoint"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$MANIFEST")"
  done
}

# Sends the step to the host that owns this terminal. Without one, REFUSED
# tells that every host answered and none knows the terminal.
find_host() {
  HOST=""
  REFUSED=1
  for ADDRESS in $(host_addresses); do
    request "$ADDRESS" "$1"
    case "$STATUS" in
      200)
        if is_our_answer; then HOST="$ADDRESS"; return; fi
        STATUS=""
        REFUSED=0
        ;;
      204|410|413) HOST="$ADDRESS"; return ;;
      401|404) ;;
      *) REFUSED=0 ;;
    esac
  done
}

# Claude starts a shell, and that shell starts this hook.
CLAUDE_PID=$(ps -o ppid= -p "$PPID" 2>/dev/null | tr -d ' ')
claude_is_gone() {
  [ -n "$CLAUDE_PID" ] && ! kill -0 "$CLAUDE_PID" 2>/dev/null
}

if [ "$EVENT" = "PostToolUse" ]; then
  find_host answered
  exit 0
fi
[ "$EVENT" = "PermissionRequest" ] || exit 0

# Claude stops this hook when the user closes the window without an answer.
on_stop() {
  trap '' TERM INT HUP
  [ -n "$CHILD_PID" ] && kill "$CHILD_PID" 2>/dev/null
  if [ -n "$HOST" ]; then request "$HOST" dismissed; else find_host dismissed; fi
  exit 0
}
trap on_stop TERM INT HUP

STEP=open
FAILURES=0
while [ "$FAILURES" -lt "$RETRY_LIMIT" ]; do
  claude_is_gone && exit 0
  [ "$SECONDS" -ge "$MAX_SECONDS" ] && exit 0
  if [ -n "$HOST" ]; then request "$HOST" "$STEP"; else find_host "$STEP"; fi
  case "$STEP:$STATUS" in
    open:200) STEP=wait; FAILURES=0; continue ;;
    wait:200) is_our_answer && cat "$WORK_DIR/output"; exit 0 ;;
    wait:204) FAILURES=0; continue ;;
    *:204|*:410|*:413) exit 0 ;;
  esac
  [ -z "$HOST" ] && [ "$REFUSED" = 1 ] && exit 0
  HOST=""
  FAILURES=$((FAILURES + 1))
  run_beside sleep "$RETRY_SECONDS"
done
exit 0
