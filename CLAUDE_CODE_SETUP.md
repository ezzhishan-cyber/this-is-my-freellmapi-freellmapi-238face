# Using FreeLLMAPI with Claude Code

FreeLLMAPI implements Anthropic's Messages API (`/v1/messages`, `/v1/messages/count_tokens`, and Anthropic-shaped `GET /v1/models`), so **Claude Code** can route directly through your FreeLLMAPI unified key (`freellmapi-...`).

## Important Rules

1. **Use the bare root URL** (without `/v1`) for `ANTHROPIC_BASE_URL` — Claude Code appends `/v1/messages` automatically.
   - Docker / self-hosted server default: `http://localhost:3001`
   - FreeLLMAPI Desktop app default: `http://127.0.0.1:31415`
   - Remote / custom host: `https://your-freellmapi-host`
2. **Use `ANTHROPIC_AUTH_TOKEN`, not `ANTHROPIC_API_KEY`** — Claude Code treats `ANTHROPIC_API_KEY` as a conflicting first-party credential and refuses to start if both are set.
3. **Set `CLAUDE_CODE_AUTO_MODE_SERVER=0`** — FreeLLMAPI routes to non-Anthropic providers, so Anthropic's server-side action review cannot run. Setting this keeps Claude Code's auto mode active using local classifier requests routed through FreeLLMAPI.

---

## Option 1: Official FreeLLMAPI CLI (Recommended)

If FreeLLMAPI is running locally on port `3001` (or `31415` for the Desktop app):

```bash
npx freellmapi setup-claude --url http://localhost:3001 --api-key <your-freellmapi-key>
```

Or launch Claude Code in one shot without persisting credentials to disk:

```bash
FREELLMAPI_URL=http://localhost:3001 FREELLMAPI_API_KEY=<your-freellmapi-key> npx freellmapi launch
```

---

## Option 2: Use This Repo's Setup Scripts

### macOS / Linux / WSL (Bash)

```bash
chmod +x scripts/setup-claude.sh
./scripts/setup-claude.sh --url http://localhost:3001 --api-key <your-freellmapi-key>
```

### Windows (PowerShell)

```powershell
.\scripts\setup-claude.ps1 -Url "http://localhost:3001" -ApiKey "<your-freellmapi-key>"
```

Both scripts safely update `~/.claude/settings.json` with:

```json
{
  "env": {
    "ANTHROPIC_BASE_URL": "http://localhost:3001",
    "ANTHROPIC_AUTH_TOKEN": "<your-freellmapi-key>",
    "ANTHROPIC_MODEL": "auto",
    "ANTHROPIC_DEFAULT_OPUS_MODEL": "auto",
    "ANTHROPIC_DEFAULT_SONNET_MODEL": "auto",
    "ANTHROPIC_DEFAULT_HAIKU_MODEL": "auto",
    "CLAUDE_CODE_AUTO_COMPACT_WINDOW": "1048576",
    "CLAUDE_CODE_ENABLE_GATEWAY_MODEL_DISCOVERY": "1",
    "CLAUDE_CODE_AUTO_MODE_SERVER": "0"
  }
}
```

---

## Option 3: Shell Environment Variables Only

### Bash / Zsh

```bash
unset ANTHROPIC_API_KEY
export ANTHROPIC_BASE_URL="http://localhost:3001"
export ANTHROPIC_AUTH_TOKEN="<your-freellmapi-key>"
export CLAUDE_CODE_AUTO_MODE_SERVER="0"
export CLAUDE_CODE_ENABLE_GATEWAY_MODEL_DISCOVERY="1"
claude
```

### PowerShell

```powershell
Remove-Item Env:ANTHROPIC_API_KEY -ErrorAction SilentlyContinue
$env:ANTHROPIC_BASE_URL = "http://localhost:3001"
$env:ANTHROPIC_AUTH_TOKEN = "<your-freellmapi-key>"
$env:CLAUDE_CODE_AUTO_MODE_SERVER = "0"
$env:CLAUDE_CODE_ENABLE_GATEWAY_MODEL_DISCOVERY = "1"
claude
```

---

## Pinning Models vs. `auto`

In the FreeLLMAPI dashboard (**Keys → Anthropic**), you can map `opus`, `sonnet`, and `haiku` families to `auto` (smart failover across your free pool), `auto:smart`, `auto:fast`, or a specific model ID such as `gemini-2.5-flash` or `qwen3-coder`. You can also switch inside Claude Code using `/model`.

## Troubleshooting

- **404 Not Found**: Check that `ANTHROPIC_BASE_URL` does **not** end with `/v1` when using older clients, and verify FreeLLMAPI is running (`curl http://localhost:3001/v1/models`).
- **"Conflicting credential" error**: Run `unset ANTHROPIC_API_KEY` (Bash) or `Remove-Item Env:ANTHROPIC_API_KEY` (PowerShell).
- **Gateway timeout on first prompt**: Some reasoning models consume small `max_tokens` budgets during thinking. In FreeLLMAPI **Keys → Anthropic**, map **Haiku** (used for fast/classifier checks) to a fast non-reasoning model or `auto:fast`.
