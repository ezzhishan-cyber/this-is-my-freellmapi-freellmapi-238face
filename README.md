# FreeLLMAPI Hub — Claude Code + Multi-Provider Chat UI

A complete workspace for using your **FreeLLMAPI** unified key (`freellmapi-...`) with:

1. **Claude Code** — One-command setup scripts, `~/.claude/settings.json` generator, and troubleshooting guide ([CLAUDE_CODE_SETUP.md](CLAUDE_CODE_SETUP.md)).
2. **Multi-Provider & Model Chat UI** — Browse all **58+ providers** and **480+ models** (merged live with your FreeLLMAPI gateway `/v1/models` readiness status), chat with streaming responses, **Internet Search** (`POST /v1/search` + DuckDuckGo/Wikipedia fallback + Gemini Google Search Grounding), **Max Tokens** control, and **Chat Limits** (max messages per conversation + session token budget).

> **Security note:** Never commit your real `freellmapi-...` key to a public repository. Put it in `.env` (gitignored) or enter it directly in the UI connection bar (stored locally in your browser). If a key was previously committed to a public repo, rotate it in your FreeLLMAPI dashboard.

---

## Quick Start

### 1. Make sure FreeLLMAPI is running

If you haven't started FreeLLMAPI yet:

- **Docker (port `3001`):**
  ```bash
  curl -fsSL https://freellmapi.co/install.sh | bash
  ```
- **Desktop app (port `31415`):** Download from [freellmapi.co](https://freellmapi.co) or GitHub Releases.

### 2. Configure `.env` (optional)

```bash
cp .env.example .env
# Edit .env and set FREELLMAPI_URL and FREELLMAPI_API_KEY
```

### 3. Start the Web UI

Requires Node.js >= 20 (zero external npm dependencies needed):

```bash
npm start
```

Open **http://localhost:3456** in your browser.

### 4. Connect Claude Code

See [CLAUDE_CODE_SETUP.md](CLAUDE_CODE_SETUP.md), run `./scripts/setup-claude.sh` (macOS/Linux) or `.\scripts\setup-claude.ps1` (Windows), or click **Claude Code Setup** inside the Web UI to copy your personalized `settings.json` and shell commands.

---

## Features

- **All Providers & Models Explorer**: Filter by all 58+ FreeLLMAPI providers, search models, filter by `Ready` / `Keyless` / `Tools` / `Vision`, sort by Smartest / Fastest / Context Window / A–Z, and inspect per-model `RPM`, `RPD`, `TPM`, `TPD`, monthly token budgets, and quirks.
- **Live Gateway Sync**: Connects to `GET /v1/models` and `GET /v1/usage` to show real-time readiness (`ready`, `needsKey`, `exhausted`) and monthly token usage.
- **Internet Search**:
  - **Auto Web Search**: Uses FreeLLMAPI `POST /v1/search` (Tavily/Exa/Brave/etc.) when configured, and falls back to live DuckDuckGo / Wikipedia search so every model can answer with cited web sources.
  - **Gemini Google Search Grounding**: Sends the `google_search` tool for native Google Search grounding on Gemini models.
- **Max Tokens & Chat Limits**:
  - Per-response **Max Tokens** slider & presets (`256` to model max).
  - **Chat Message Limit** (e.g., 10 / 20 / 50 / 100 messages per conversation) with live progress bar and enforcement.
  - **Session Token Limit** & **Context History Window Limit** to protect free-tier quotas.

## Refreshing the Local Model Catalog

```bash
npm run sync-catalog
```

## Running Tests

```bash
npm test
```
