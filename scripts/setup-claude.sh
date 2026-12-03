#!/usr/bin/env bash
set -euo pipefail

URL="${FREELLMAPI_URL:-}"
API_KEY="${FREELLMAPI_API_KEY:-}"
MODEL="${FREELLMAPI_CLAUDE_MODEL:-auto}"
CONTEXT_WINDOW="${FREELLMAPI_CONTEXT_WINDOW:-1048576}"
DRY_RUN=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --url) URL="$2"; shift 2 ;;
    --api-key) API_KEY="$2"; shift 2 ;;
    --model) MODEL="$2"; shift 2 ;;
    --context-window) CONTEXT_WINDOW="$2"; shift 2 ;;
    --dry-run) DRY_RUN=1; shift ;;
    -h|--help)
      cat <<'EOF'
Usage: ./scripts/setup-claude.sh [options]

Options:
  --url <url>                FreeLLMAPI root URL (default: auto-detect 3001 or 31415)
  --api-key <key>            Unified FreeLLMAPI key (freellmapi-...)
  --model <model-id>         Default model or auto alias (default: auto)
  --context-window <tokens>  Auto-compact window (default: 1048576)
  --dry-run                  Print generated ~/.claude/settings.json without writing
EOF
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

# Load .env from repo root if present
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
if [[ -f "$REPO_ROOT/.env" ]]; then
  set -a
  # shellcheck disable=SC1091
  source "$REPO_ROOT/.env"
  set +a
  URL="${URL:-${FREELLMAPI_URL:-}}"
  API_KEY="${API_KEY:-${FREELLMAPI_API_KEY:-}}"
fi

# Auto-detect running FreeLLMAPI port if URL wasn't given
if [[ -z "$URL" ]]; then
  if curl -fsS --max-time 2 "http://localhost:3001/v1/models" >/dev/null 2>&1; then
    URL="http://localhost:3001"
  elif curl -fsS --max-time 2 "http://127.0.0.1:31415/v1/models" >/dev/null 2>&1; then
    URL="http://127.0.0.1:31415"
  else
    URL="http://localhost:3001"
  fi
fi

# Normalize URL: Claude Code appends /v1/messages itself, so strip trailing / and /v1
URL="${URL%/}"
URL="${URL%/v1}"

if [[ -z "$API_KEY" || "$API_KEY" == "freellmapi-your-unified-key" ]]; then
  read -r -p "Enter your FreeLLMAPI unified key (freellmapi-...): " API_KEY
fi

if [[ -z "$API_KEY" ]]; then
  echo "Error: --api-key (or FREELLMAPI_API_KEY) is required." >&2
  exit 1
fi

CLAUDE_DIR="$HOME/.claude"
SETTINGS_FILE="$CLAUDE_DIR/settings.json"

NEW_JSON="$(node -e '
const fs = require("fs");
const settingsPath = process.argv[1];
const [baseUrl, apiKey, model, compactWindow] = process.argv.slice(2);
let existing = {};
if (fs.existsSync(settingsPath)) {
  try { existing = JSON.parse(fs.readFileSync(settingsPath, "utf8")); } catch {}
}
existing.env = {
  ...(existing.env || {}),
  ANTHROPIC_BASE_URL: baseUrl,
  ANTHROPIC_AUTH_TOKEN: apiKey,
  ANTHROPIC_MODEL: model,
  ANTHROPIC_DEFAULT_OPUS_MODEL: model,
  ANTHROPIC_DEFAULT_SONNET_MODEL: model,
  ANTHROPIC_DEFAULT_HAIKU_MODEL: model,
  CLAUDE_CODE_AUTO_COMPACT_WINDOW: String(compactWindow),
  CLAUDE_CODE_ENABLE_GATEWAY_MODEL_DISCOVERY: "1",
  CLAUDE_CODE_AUTO_MODE_SERVER: "0",
};
delete existing.env.ANTHROPIC_API_KEY;
console.log(JSON.stringify(existing, null, 2));
' "$SETTINGS_FILE" "$URL" "$API_KEY" "$MODEL" "$CONTEXT_WINDOW")"

if [[ "$DRY_RUN" -eq 1 ]]; then
  echo "Dry run — would write $SETTINGS_FILE:"
  echo "$NEW_JSON"
  exit 0
fi

mkdir -p "$CLAUDE_DIR"
printf '%s\n' "$NEW_JSON" > "$SETTINGS_FILE"
chmod 600 "$SETTINGS_FILE"

echo "Updated $SETTINGS_FILE for FreeLLMAPI ($URL)."

# Test Anthropic endpoint discovery
HTTP_CODE="$(curl -s -o /dev/null -w "%{http_code}" --max-time 4 \
  -H "x-api-key: $API_KEY" \
  -H "anthropic-version: 2023-06-01" \
  "$URL/v1/models" || true)"

if [[ "$HTTP_CODE" == "200" ]]; then
  echo "Verified: FreeLLMAPI gateway responded HTTP 200 on $URL/v1/models."
else
  echo "Note: $URL/v1/models returned HTTP ${HTTP_CODE:-unreachable}."
  echo "Make sure your FreeLLMAPI server or Desktop app is running before starting 'claude'."
fi

echo ""
echo "Important: make sure ANTHROPIC_API_KEY is unset in your shell, then run:"
echo "  unset ANTHROPIC_API_KEY && claude"
