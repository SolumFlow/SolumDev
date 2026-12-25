#!/bin/bash
{{MARKER}}
# SUPERSET_* wins so existing overrides keep working; PARADEV_* fills in when it is unset.
SUPERSET_TERMINAL_ID="${SUPERSET_TERMINAL_ID:-${PARADEV_TERMINAL_ID:-}}"
SUPERSET_TAB_ID="${SUPERSET_TAB_ID:-${PARADEV_TAB_ID:-}}"
SUPERSET_PANE_ID="${SUPERSET_PANE_ID:-${PARADEV_PANE_ID:-}}"
SUPERSET_WORKSPACE_ID="${SUPERSET_WORKSPACE_ID:-${PARADEV_WORKSPACE_ID:-}}"
SUPERSET_HOME_DIR="${SUPERSET_HOME_DIR:-${PARADEV_HOME_DIR:-}}"
SUPERSET_HOST_AGENT_HOOK_URL="${SUPERSET_HOST_AGENT_HOOK_URL:-${PARADEV_HOST_AGENT_HOOK_URL:-}}"
SUPERSET_ENV="${SUPERSET_ENV:-${PARADEV_ENV:-}}"
# CLI agent lifecycle hook — POSTs an AgentIdentity payload to the
# host-service endpoint.

# Apple ships a universal /usr/bin/curl; a PATH curl can be the wrong arch (x86_64 Anaconda on Apple Silicon).
CURL_BIN=/usr/bin/curl
[ -x "$CURL_BIN" ] || CURL_BIN=$(command -v curl)

# Byte matching: the pattern matching below is many times slower in a UTF-8 locale.
LC_ALL=C

# Codex passes JSON as argv; Claude/Mastra/Droid/Kimi/Grok pipe via stdin.
# Linux cannot reopen a socket through /dev/stdin, so cat reads what that left.
if [ -n "$1" ]; then
  INPUT="$1"
else
  { INPUT=$(</dev/stdin); } 2>/dev/null
  [ -n "$INPUT" ] || INPUT=$(cat)
fi

# Agent hook configs are global, so this can fire in sessions launched
# outside Superset terminals (including via stale entries from older
# installs). Only Superset terminals set SUPERSET_* vars; the agent-supplied
# payload alone must never dispatch.
[ -n "$SUPERSET_TERMINAL_ID" ] || [ -n "$SUPERSET_TAB_ID" ] || exit 0

# Which agent this event belongs to. A Superset wrapper exports
# SUPERSET_AGENT_ID for the process it launches (first-wins, so a CLI an
# agent runs from a tool call keeps the terminal's identity), and every
# hook config Superset writes inlines SUPERSET_HOOK_HARNESS, the harness
# whose config fired. The two can disagree: cursor-agent replays
# ~/.claude/settings.json, so Claude's config fires inside a Cursor session;
# and Claude's Bash tool running `codex exec` fires Codex's config under a
# Claude terminal. Neither is this terminal's lifecycle — the replay is
# covered by Cursor's own hooks and the nested run belongs to a child
# process — so a foreign harness's event is dropped rather than allowed to
# relabel the terminal (and hand its session id to the wrong agent's
# resume). A config firing with no wrapper identity at all names the agent
# itself: the binary was resolved from the system PATH.
AGENT_ID="$SUPERSET_AGENT_ID"
if [ -z "$AGENT_ID" ]; then
  # cursor-agent stamps CURSOR_AGENT/CURSOR_CLI/CURSOR_VERSION into its env;
  # without a wrapper that is the only sign Claude's config is being replayed.
  if [ "$SUPERSET_HOOK_HARNESS" = "claude" ] && { [ -n "$CURSOR_AGENT" ] || [ -n "$CURSOR_CLI" ] || [ -n "$CURSOR_VERSION" ]; }; then
    exit 0
  fi
  AGENT_ID="$SUPERSET_HOOK_HARNESS"
elif [ -n "$SUPERSET_HOOK_HARNESS" ] && [ "$SUPERSET_HOOK_HARNESS" != "$AGENT_ID" ]; then
  exit 0
fi

# Claude Code and Codex set agent_id only when the hook fires inside a
# subagent (Task tool / spawn_agent). Subagent activity must not drive
# terminal-level agent status, notifications, or the session id binding —
# only the main loop counts. It is forwarded separately so the host can keep
# a per-terminal roster of live subagents (see notifications.hook).
# Snake_case is the Claude schema shared by Codex and most forks; camelCase
# covers harnesses that serialize like Grok. Add an alias here, nothing
# downstream cares which spelling arrived.
# First match only: a key can recur in nested objects (Claude's SubagentStop
# repeats agent_type inside background_tasks). Sets FIELD instead of printing,
# because a command substitution costs a process on every hook.
read_field() {
  FIELD_SOURCE="$1"
  shift
  for KEY in "$@"; do
    FIELD_PATTERN="\"$KEY\"[[:space:]]*:[[:space:]]*\"([^\"]*)\""
    if [[ $FIELD_SOURCE =~ $FIELD_PATTERN ]]; then
      FIELD="${BASH_REMATCH[1]}"
      [ -n "$FIELD" ] && return
    fi
  done
  FIELD=""
}
# A tool's own input or result can name an agent too: Claude's Agent tool
# result carries the child's agentId. Claude writes the hook's own fields
# before tool_input, so its markers are read from there. The cut is quadratic
# when the text is absent, so it only runs on text known to contain it.
MARKER_FIELDS="$INPUT"
if [ "$AGENT_ID" = "claude" ]; then
  INPUT_HEAD="${INPUT:0:4096}"
  if [[ $INPUT_HEAD == *'"tool_input"'* ]]; then
    MARKER_FIELDS="${INPUT_HEAD%%'"tool_input"'*}"
  elif [[ $INPUT == *'"tool_input"'* ]]; then
    MARKER_FIELDS="${INPUT%%'"tool_input"'*}"
  fi
fi
HOOK_FIELDS="$MARKER_FIELDS"
case "$MARKER_FIELDS" in
  *'"session_id"'*'"hook_event_name"'* | *'"hook_event_name"'*'"session_id"'*) ;;
  *) HOOK_FIELDS="$INPUT" ;;
esac
read_field "$MARKER_FIELDS" agent_id agentId
SUBAGENT_ID="$FIELD"
read_field "$MARKER_FIELDS" agent_type agentType
SUBAGENT_TYPE="$FIELD"
# transcript_path is the file the hook ran against (Claude: the parent
# session; Codex: the child's own rollout); agent_transcript_path is the
# child's transcript on SubagentStop. The host derives the child's file from
# them so the subagent pane can follow it, and on a main-loop event keeps
# transcript_path so a handoff reads the session where the harness wrote it.
read_field "$HOOK_FIELDS" transcript_path transcriptPath
TRANSCRIPT_PATH="$FIELD"
read_field "$HOOK_FIELDS" agent_transcript_path agentTranscriptPath
AGENT_TRANSCRIPT_PATH="$FIELD"

read_field "$HOOK_FIELDS" session_id sessionId conversationId
HOOK_SESSION_ID="$FIELD"
read_field "$HOOK_FIELDS" resourceId resource_id
RESOURCE_ID="$FIELD"
SESSION_ID=${RESOURCE_ID:-$HOOK_SESSION_ID}
if [ -z "$SESSION_ID" ]; then
  # Codex's legacy notify callback (agent-turn-complete) carries the
  # resumable id as thread-id — the same id `codex resume` takes.
  read_field "$HOOK_FIELDS" thread-id thread_id
  SESSION_ID="$FIELD"
fi

# Claude/Mastra/Droid/Kimi use "hook_event_name"; Grok uses camelCase
# "hookEventName" (snake_case values, mapped server-side); Codex uses "type".
# Antigravity's payload names no event, so its hook config sets
# SUPERSET_HOOK_EVENT. It wins over the payload, which carries the user's
# prompt text verbatim.
EVENT_TYPE="$SUPERSET_HOOK_EVENT"
if [ -z "$EVENT_TYPE" ]; then
  read_field "$HOOK_FIELDS" hook_event_name hookEventName
  EVENT_TYPE="$FIELD"
fi
if [ -z "$EVENT_TYPE" ]; then
  read_field "$HOOK_FIELDS" type
  case "$FIELD" in
    agent-turn-complete|task_complete) EVENT_TYPE="Stop" ;;
    task_started) EVENT_TYPE="Start" ;;
    exec_approval_request|apply_patch_approval_request|request_user_input)
      EVENT_TYPE="PermissionRequest"
      ;;
  esac
fi

# Grok serializes its configured Notification event as lowercase
# "notification". Only subtypes where the agent is blocked waiting on the
# user count: permission_prompt (tool/plan approval) and elicitation_dialog
# (ask_user_question — the common case, since Superset launches grok with
# --always-approve so tool approvals rarely prompt). Keep the case pattern
# in sync with GROK_BLOCKING_NOTIFICATION_TYPES in agent-wrappers-grok.ts.
if [ "$EVENT_TYPE" = "notification" ]; then
  read_field "$HOOK_FIELDS" notificationType notification_type
  case "$FIELD" in
    permission_prompt|elicitation_dialog) EVENT_TYPE="PermissionRequest" ;;
    *) exit 0 ;;
  esac
fi

# UserPromptSubmit normalizes here; other aliases are mapped server-side
# by mapEventType so the wire stays a single source of truth.
[ "$EVENT_TYPE" = "UserPromptSubmit" ] && EVENT_TYPE="Start"

# Never default to "Stop" on parse failure — silent drop is safer than
# a false completion notification.
[ -z "$EVENT_TYPE" ] && exit 0

DEBUG_HOOKS_ENABLED="0"
if [ -n "$SUPERSET_DEBUG_HOOKS" ]; then
  case "$SUPERSET_DEBUG_HOOKS" in
    1|true|TRUE|True|yes|YES|on|ON) DEBUG_HOOKS_ENABLED="1" ;;
  esac
elif [ "$SUPERSET_ENV" = "development" ] || [ "$NODE_ENV" = "development" ]; then
  DEBUG_HOOKS_ENABLED="1"
fi

debug_log() {
  [ "$DEBUG_HOOKS_ENABLED" = "1" ] || return 0
  printf '%s [notify-hook] %s\n' "$(date -u '+%Y-%m-%dT%H:%M:%SZ' 2>/dev/null || date)" "$*" >> "${SUPERSET_HOOK_DEBUG_LOG:-/tmp/superset-agent-hooks.log}" 2>/dev/null || true
}

# Codex 0.177 fires PreToolUse, then rejects request_user_input outside Plan mode
# unless default_mode_request_user_input is on. Default turns omit turn_context's mode.
codex_collaboration_mode() {
  grep -F "$1" "$TRANSCRIPT_PATH" 2>/dev/null | tail -n 1 \
    | grep -oE '"collaboration_mode":\{"mode":"[a-z_]+"' | head -n 1 | grep -oE '"[a-z_]+"$' | tr -d '"'
}
codex_config_enables_default_mode_questions() {
  awk -v profile="$SUPERSET_CODEX_PROFILE" '
    /^[[:space:]]*#/ { next }
    { line = $0; gsub(/[[:space:]"]/, "", line) }
    line ~ /^\[/ { table = line; gsub(/^\[+|\]+$/, "", table); next }
    table == "" && line ~ /^profile=/ { if (profile == "") { profile = line; sub(/^profile=/, "", profile); sub(/#.*/, "", profile) } next }
    line ~ /(^|[.{,])default_mode_request_user_input=true([,}#]|$)/ {
      key = line; sub(/default_mode_request_user_input=true.*/, "", key); sub(/=\{.*/, ".", key)
      found[++n] = (table == "" ? "" : table ".") key
    }
    END {
      for (i = 1; i <= n; i++) if (found[i] == "features." || (profile != "" && found[i] == "profiles." profile ".features.")) exit 0
      exit 1
    }
  ' "$1" 2>/dev/null
}
codex_default_mode_questions_enabled() {
  case "$SUPERSET_CODEX_DEFAULT_MODE_QUESTIONS" in
    1) return 0 ;;
    0) return 1 ;;
  esac
  codex_config_enables_default_mode_questions "${CODEX_HOME:-$HOME/.codex}/config.toml" && return 0
  codex_config_enables_default_mode_questions "${SUPERSET_CODEX_SYSTEM_CONFIG:-/etc/codex/config.toml}" && return 0
  read_field "$HOOK_FIELDS" cwd
  CODEX_DIR="$FIELD"
  while [ -n "$CODEX_DIR" ]; do
    codex_config_enables_default_mode_questions "$CODEX_DIR/.codex/config.toml" && return 0
    [ "$CODEX_DIR" = "/" ] && break
    CODEX_DIR=$(dirname "$CODEX_DIR")
  done
  return 1
}
CODEX_TOOL_NAME=""
if [ "$AGENT_ID" = "codex" ] && [ "$EVENT_TYPE" = "PreToolUse" ]; then
  read_field "$HOOK_FIELDS" tool_name
  CODEX_TOOL_NAME="$FIELD"
fi
if [ "$CODEX_TOOL_NAME" = "request_user_input" ] && [ -f "$TRANSCRIPT_PATH" ]; then
  COLLABORATION_MODE=$(codex_collaboration_mode '"type":"turn_context"')
  [ -n "$COLLABORATION_MODE" ] || COLLABORATION_MODE=$(codex_collaboration_mode '"type":"thread_settings_applied"')
  if [ "$COLLABORATION_MODE" = "default" ] && ! codex_default_mode_questions_enabled; then
    DROP_MESSAGE="dropped request_user_input that Codex rejects in $COLLABORATION_MODE mode terminalId=$SUPERSET_TERMINAL_ID"
    [ "$DEBUG_HOOKS_ENABLED" = "1" ] && echo "[notify-hook] $DROP_MESSAGE" >&2
    debug_log "$DROP_MESSAGE"
    exit 0
  fi
fi

if [ "$DEBUG_HOOKS_ENABLED" = "1" ]; then
  echo "[notify-hook] event=$EVENT_TYPE terminalId=$SUPERSET_TERMINAL_ID agentId=$AGENT_ID subagentId=$SUBAGENT_ID sessionId=$SESSION_ID hookSessionId=$HOOK_SESSION_ID resourceId=$RESOURCE_ID paneId=$SUPERSET_PANE_ID tabId=$SUPERSET_TAB_ID workspaceId=$SUPERSET_WORKSPACE_ID" >&2
fi

# Appends one JSON string member to PAYLOAD, with the separator it is given.
append_json_string() {
  ESCAPED=${3//\\/\\\\}
  ESCAPED=${ESCAPED//\"/\\\"}
  PAYLOAD="$PAYLOAD$1\"$2\":\"$ESCAPED\""
}

# Resolve the host-service endpoint at call time. SUPERSET_HOST_AGENT_HOOK_URL
# is frozen into the agent's env at terminal creation; after a host-service
# restart on a new port it would point at a dead socket forever (a live
# process's env can't change). Each org's manifest
# (~/.paradev/host/<orgId>/manifest.json) is rewritten with the live endpoint
# on every start, so it never goes stale. Try the env URL first (fast path),
# then every org manifest's endpoint. Only the host that owns this terminal
# answers "ignored":false; probing the other orgs' hosts is a harmless no-op.
#
# Sets HOOK_ACCEPTED=1 when an owning host took the event and
# HOOK_DELIVERED_2XX=1 when any host answered 2xx.
HOME_DIR="${SUPERSET_HOME_DIR:-$HOME/{{APP_HOME_DIR_NAME}}}"
dispatch_to_host() {
  DISPATCH_PAYLOAD="$1"
  HOOK_ACCEPTED="0"
  HOOK_DELIVERED_2XX="0"
  HOOK_CANDIDATE_URLS="$SUPERSET_HOST_AGENT_HOOK_URL"
  for MANIFEST_FILE in "$HOME_DIR"/host/*/manifest.json; do
    [ -f "$MANIFEST_FILE" ] || continue
    { MANIFEST=$(<"$MANIFEST_FILE"); } 2>/dev/null
    read_field "$MANIFEST" endpoint
    [ -n "$FIELD" ] || continue
    HOOK_CANDIDATE_URLS="$HOOK_CANDIDATE_URLS $FIELD/trpc/notifications.hook"
  done

  SEEN_HOOK_URLS=""
  for HOOK_URL in $HOOK_CANDIDATE_URLS; do
    case " $SEEN_HOOK_URLS " in *" $HOOK_URL "*) continue ;; esac
    SEEN_HOOK_URLS="$SEEN_HOOK_URLS $HOOK_URL"

    RESPONSE=$("$CURL_BIN" -sX POST "$HOOK_URL" \
      --connect-timeout 2 --max-time 5 \
      -H "Content-Type: application/json" \
      -d "$DISPATCH_PAYLOAD" \
      -w "|%{http_code}" 2>/dev/null)
    STATUS_CODE="${RESPONSE##*|}"
    BODY="${RESPONSE%|*}"

    if [ "$DEBUG_HOOKS_ENABLED" = "1" ]; then
      echo "[notify-hook] host-service dispatched status=$STATUS_CODE url=$HOOK_URL" >&2
    fi
    debug_log "host-service status=$STATUS_CODE url=$HOOK_URL body=$BODY"

    # "ignored":false means the owning host accepted and fanned out the event.
    case "$BODY" in
      *'"ignored":false'*|*'"ignored": false'*) HOOK_ACCEPTED="1"; return 0 ;;
    esac
    case "$STATUS_CODE" in
      2*) HOOK_DELIVERED_2XX="1" ;;
    esac
  done
  return 0
}

# A finished tool only says "still working". Within a minute of the same report
# for the same session the host learns nothing from it, so it is not sent. The
# minute keeps a live subagent far inside the host's ten-minute stale limit.
# Every other event is always sent and empties the record, before and after the
# send, so a tool that finishes beside a prompt cannot hide the next report.
REPEAT_WINDOW_SECONDS=60
REPORT_DIR="$HOME_DIR/agent-hook-reports"
REPORT_FILE=""
REPORT_KEY=""
case "$SUPERSET_TERMINAL_ID$SUBAGENT_ID" in
  "" | *[!A-Za-z0-9_-]*) ;;
  *) REPORT_FILE="$REPORT_DIR/$SUPERSET_TERMINAL_ID${SUBAGENT_ID:+.$SUBAGENT_ID}" ;;
esac
IS_TOOL_REPORT=false
case "$EVENT_TYPE" in
  PostToolUse|PostToolUseFailure|postToolUse|post_tool_use|post_tool_use_failure) IS_TOOL_REPORT=true ;;
esac

forget_report() {
  [ -n "$REPORT_FILE" ] && [ -s "$REPORT_FILE" ] && : > "$REPORT_FILE"
}
exit_if_repeated() {
  [ -n "$REPORT_FILE" ] || return
  REPORT_KEY="$EVENT_TYPE $AGENT_ID $1 $SUPERSET_AGENT_LAUNCH_ID"
  NOW="${EPOCHSECONDS:-$(date +%s)}"
  LAST_KEY=""
  LAST_AT=""
  LAST_END=""
  [ -s "$REPORT_FILE" ] && { IFS= read -r LAST_KEY; IFS= read -r LAST_AT; IFS= read -r LAST_END; } 2>/dev/null < "$REPORT_FILE"
  [ "$LAST_END" = "end" ] && [ "$LAST_KEY" = "$REPORT_KEY" ] || return
  case "$LAST_AT" in "" | *[!0-9]*) return ;; esac
  [ "$NOW" -ge "$LAST_AT" ] && [ $((NOW - LAST_AT)) -lt "$REPEAT_WINDOW_SECONDS" ] && exit 0
}
remember_report() {
  [ -n "$REPORT_FILE" ] && [ "$HOOK_ACCEPTED" = "1" ] || return
  [ -d "$REPORT_DIR" ] || mkdir -p "$REPORT_DIR" 2>/dev/null
  { printf '%s\n%s\nend\n' "$REPORT_KEY" "$NOW" > "$REPORT_FILE"; } 2>/dev/null
}
# A terminal that dies without a goodbye leaves its file for a later session.
remove_reports() {
  case "$EVENT_TYPE" in
    Detached|detached|SessionEnd|sessionEnd|session_end)
      [ -n "$REPORT_FILE" ] && [ -e "$REPORT_FILE" ] && rm -f "$REPORT_FILE" "$REPORT_FILE".* 2>/dev/null
      ;;
    Attached|attached|SessionStart|sessionStart|session_start)
      [ -d "$REPORT_DIR" ] && find "$REPORT_DIR" -type f -mtime +1 -delete 2>/dev/null
      ;;
  esac
}
send_report() {
  if [ "$IS_TOOL_REPORT" = true ]; then
    dispatch_to_host "$1"
    remember_report
  else
    forget_report
    dispatch_to_host "$1"
    forget_report
  fi
}

# Subagent events go to the host-service roster only: no
# session id (a Codex child's session_id is its own thread, never the
# terminal's resumable session), and the raw event name so the host can tell
# a start from a stop.
if [ -n "$SUBAGENT_ID" ]; then
  debug_log "subagent event=$EVENT_TYPE terminalId=$SUPERSET_TERMINAL_ID agentId=$AGENT_ID subagentId=$SUBAGENT_ID subagentType=$SUBAGENT_TYPE"
  [ -n "$SUPERSET_TERMINAL_ID" ] || exit 0
  [ "$IS_TOOL_REPORT" = true ] && exit_if_repeated "$HOOK_SESSION_ID"
  PAYLOAD='{"json":'
  append_json_string "{" terminalId "$SUPERSET_TERMINAL_ID"
  append_json_string "," eventType "$EVENT_TYPE"
  PAYLOAD="$PAYLOAD,\"subagent\":"
  append_json_string "{" id "$SUBAGENT_ID"
  append_json_string "," type "$SUBAGENT_TYPE"
  append_json_string "," sessionId "$HOOK_SESSION_ID"
  append_json_string "," transcriptPath "$TRANSCRIPT_PATH"
  append_json_string "," agentTranscriptPath "$AGENT_TRANSCRIPT_PATH"
  send_report "$PAYLOAD}}}"
  exit 0
fi

debug_log "event=$EVENT_TYPE terminalId=$SUPERSET_TERMINAL_ID agentId=$AGENT_ID sessionId=$SESSION_ID hookSessionId=$HOOK_SESSION_ID resourceId=$RESOURCE_ID tabId=$SUPERSET_TAB_ID"

[ "$IS_TOOL_REPORT" = true ] && exit_if_repeated "$SESSION_ID"


PREVIEW_FIELD=""
PREVIEW_KEYS="last_assistant_message last-assistant-message message"
case "$EVENT_TYPE" in
  StopFailure|stop_failure|Failed|failed) PREVIEW_KEYS="error_details error_message message last_assistant_message last-assistant-message" ;;
  PermissionRequest|Elicitation|Notification|notification|PreToolUse|preToolUse|pre_tool_use|exec_approval_request|apply_patch_approval_request|request_user_input) PREVIEW_KEYS="message last_assistant_message last-assistant-message" ;;
esac
case "$EVENT_TYPE" in
  Stop|stop|Interrupt|AfterAgent|agent-turn-complete|task_complete|post_agent|post_agent_turn|StopFailure|stop_failure|Failed|failed|PermissionRequest|Elicitation|Notification|notification|PreToolUse|preToolUse|pre_tool_use|exec_approval_request|apply_patch_approval_request|request_user_input)
    for PREVIEW_KEY in $PREVIEW_KEYS; do
      PREVIEW_PATTERN="\"$PREVIEW_KEY\""'[[:space:]]*:[[:space:]]*("[^"\]*(\\.[^"\]*)*")'
      if [[ $INPUT =~ $PREVIEW_PATTERN ]] && [ "${BASH_REMATCH[1]}" != '""' ]; then
        PREVIEW_FIELD=",\"preview\":${BASH_REMATCH[1]}"
        break
      fi
    done
    ;;
esac

REPORT_ACCOUNT=false
case "$EVENT_TYPE" in
  Attached|attached|SessionStart|sessionStart|session_start)
    ACCOUNT_PROFILE=""
    ACCOUNT_API_KEY=false
    case "$AGENT_ID" in
      claude)
        ACCOUNT_PROFILE="$CLAUDE_CONFIG_DIR"
        [ -n "$ANTHROPIC_API_KEY" ] && ACCOUNT_API_KEY=true
        if [ -n "$ANTHROPIC_AUTH_TOKEN$ANTHROPIC_BASE_URL$CLAUDE_CODE_USE_BEDROCK$CLAUDE_CODE_USE_VERTEX$CLAUDE_CODE_USE_FOUNDRY" ]; then
          ACCOUNT_PROFILE="__unverified__"
          ACCOUNT_API_KEY=false
        fi
        ;;
      codex)
        ACCOUNT_PROFILE="$CODEX_HOME"
        [ -n "$OPENAI_API_KEY" ] && ACCOUNT_API_KEY=true
        if [ -n "$OPENAI_BASE_URL" ]; then
          ACCOUNT_PROFILE="__unverified__"
          ACCOUNT_API_KEY=false
        fi
        ;;
    esac
    if [ "$AGENT_ID" = "claude" ] || [ "$AGENT_ID" = "codex" ]; then
      REPORT_ACCOUNT=true
    fi
    ;;
esac

if [ -n "$SUPERSET_TERMINAL_ID" ]; then
  PAYLOAD='{"json":'
  append_json_string "{" terminalId "$SUPERSET_TERMINAL_ID"
  append_json_string "," eventType "$EVENT_TYPE"
  PAYLOAD="$PAYLOAD,\"agent\":"
  append_json_string "{" agentId "$AGENT_ID"
  append_json_string "," sessionId "$SESSION_ID"
  PAYLOAD="$PAYLOAD}$PREVIEW_FIELD"
  if [ "$REPORT_ACCOUNT" = true ]; then
    append_json_string "," accountProfile "$ACCOUNT_PROFILE"
    PAYLOAD="$PAYLOAD,\"apiKey\":$ACCOUNT_API_KEY"
  fi
  [ -n "$TRANSCRIPT_PATH" ] && append_json_string "," transcriptPath "$TRANSCRIPT_PATH"
  [ -n "$SUPERSET_AGENT_LAUNCH_ID" ] && append_json_string "," launchId "$SUPERSET_AGENT_LAUNCH_ID"
  [ -n "$SUPERSET_ACCOUNT_ATTRIBUTION_TOKEN" ] && append_json_string "," attributionToken "$SUPERSET_ACCOUNT_ATTRIBUTION_TOKEN"
  send_report "$PAYLOAD}}"
  remove_reports
fi

exit 0
