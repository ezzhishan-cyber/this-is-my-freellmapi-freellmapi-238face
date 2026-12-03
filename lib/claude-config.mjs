import { normalizeBaseUrl } from './catalog.mjs';

export function buildClaudeConfig({
  baseUrl = 'http://localhost:3001',
  apiKey = 'freellmapi-your-unified-key',
  model = 'auto',
  contextWindow = 1048576,
}) {
  const root = normalizeBaseUrl(baseUrl || 'http://localhost:3001') || 'http://localhost:3001';
  const cleanKey = String(apiKey || '').trim() || 'freellmapi-your-unified-key';
  const cleanModel = String(model || 'auto').trim() || 'auto';
  const compactWindow = Math.max(16384, Number(contextWindow) || 1048576);

  const settingsJson = {
    env: {
      ANTHROPIC_BASE_URL: root,
      ANTHROPIC_AUTH_TOKEN: cleanKey,
      ANTHROPIC_MODEL: cleanModel,
      ANTHROPIC_DEFAULT_OPUS_MODEL: cleanModel,
      ANTHROPIC_DEFAULT_SONNET_MODEL: cleanModel,
      ANTHROPIC_DEFAULT_HAIKU_MODEL: cleanModel,
      CLAUDE_CODE_AUTO_COMPACT_WINDOW: String(compactWindow),
      CLAUDE_CODE_ENABLE_GATEWAY_MODEL_DISCOVERY: '1',
      CLAUDE_CODE_AUTO_MODE_SERVER: '0',
    },
  };

  const bashCommands = [
    `export ANTHROPIC_BASE_URL="${root}"`,
    `export ANTHROPIC_AUTH_TOKEN="${cleanKey}"`,
    `export CLAUDE_CODE_AUTO_MODE_SERVER="0"`,
    `export CLAUDE_CODE_ENABLE_GATEWAY_MODEL_DISCOVERY="1"`,
    `claude`,
  ].join('\n');

  const powershellCommands = [
    `$env:ANTHROPIC_BASE_URL = "${root}"`,
    `$env:ANTHROPIC_AUTH_TOKEN = "${cleanKey}"`,
    `$env:CLAUDE_CODE_AUTO_MODE_SERVER = "0"`,
    `$env:CLAUDE_CODE_ENABLE_GATEWAY_MODEL_DISCOVERY = "1"`,
    `claude`,
  ].join('\n');

  const npxCommand = `npx freellmapi setup-claude --url ${root} --api-key ${cleanKey}`;

  return {
    baseUrl: root,
    settingsJson,
    bashCommands,
    powershellCommands,
    npxCommand,
  };
}
