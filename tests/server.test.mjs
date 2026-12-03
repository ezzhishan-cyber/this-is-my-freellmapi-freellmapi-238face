import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCatalog, mergeModelsWithGateway, normalizeBaseUrl } from '../lib/catalog.mjs';
import { buildClaudeConfig } from '../lib/claude-config.mjs';
import { formatSearchContext, parseDuckDuckGoHtml, runWebSearch } from '../lib/search.mjs';
import { createAppServer } from '../server.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const catalogPath = path.join(rootDir, 'data', 'catalog.json');

test('normalizeBaseUrl strips trailing slashes and /v1', () => {
  assert.equal(normalizeBaseUrl('http://localhost:3001/v1/'), 'http://localhost:3001');
  assert.equal(normalizeBaseUrl('http://127.0.0.1:31415/v1'), 'http://127.0.0.1:31415');
  assert.equal(normalizeBaseUrl('https://my-gateway.example.com/'), 'https://my-gateway.example.com');
  assert.throws(() => normalizeBaseUrl('ftp://invalid.local'), /http:\/\/ or https:\/\//);
});

test('mergeModelsWithGateway merges catalog and live gateway status', () => {
  const catalog = loadCatalog(catalogPath);
  const merged = mergeModelsWithGateway(
    catalog,
    {
      data: [
        { id: 'auto', execution_status: 'ready' },
        { id: 'gemini-3.5-flash', execution_status: 'ready' },
        { id: 'custom-local-llama', owned_by: 'ollama', execution_status: 'ready', context_window: 65536 },
      ],
    },
    true,
  );

  assert.ok(merged.platforms.length >= 45, 'should include chat catalog providers');
  assert.ok(merged.models.length >= 480, 'should include catalog models');

  const gemini = merged.models.find((m) => m.id === 'gemini-3.5-flash');
  assert.equal(gemini.executionStatus, 'ready');
  assert.equal(gemini.inLiveGateway, true);

  const custom = merged.models.find((m) => m.id === 'custom-local-llama');
  assert.ok(custom, 'should include custom gateway model');
  assert.equal(custom.platform, 'ollama');
  assert.equal(custom.contextWindow, 65536);
});

test('buildClaudeConfig produces Claude Code settings without /v1', () => {
  const cfg = buildClaudeConfig({
    baseUrl: 'http://localhost:3001/v1',
    apiKey: 'freellmapi-test-token',
    model: 'auto:smart',
    contextWindow: 262144,
  });

  assert.equal(cfg.baseUrl, 'http://localhost:3001');
  assert.equal(cfg.settingsJson.env.ANTHROPIC_BASE_URL, 'http://localhost:3001');
  assert.equal(cfg.settingsJson.env.ANTHROPIC_AUTH_TOKEN, 'freellmapi-test-token');
  assert.equal(cfg.settingsJson.env.ANTHROPIC_MODEL, 'auto:smart');
  assert.equal(cfg.settingsJson.env.CLAUDE_CODE_AUTO_MODE_SERVER, '0');
  assert.equal(cfg.settingsJson.env.CLAUDE_CODE_ENABLE_GATEWAY_MODEL_DISCOVERY, '1');
  assert.equal(cfg.settingsJson.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW, '262144');
  assert.equal(cfg.settingsJson.env.ANTHROPIC_API_KEY, undefined);
});

test('parseDuckDuckGoHtml extracts decoded links and snippets', () => {
  const sampleHtml = `
    <div class="result">
      <a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Fnews">Example News</a>
      <a class="result__snippet">Latest AI model benchmarks &amp; updates.</a>
    </div>
  `;
  const results = parseDuckDuckGoHtml(sampleHtml, 5);
  assert.equal(results.length, 1);
  assert.equal(results[0].url, 'https://example.com/news');
  assert.equal(results[0].title, 'Example News');
  assert.equal(results[0].snippet, 'Latest AI model benchmarks & updates.');
});

test('runWebSearch prefers FreeLLMAPI /v1/search and falls back to DDG/Wikipedia', async () => {
  const gatewayRes = await runWebSearch({
    query: 'freellmapi',
    baseUrl: 'http://localhost:3001',
    apiKey: 'freellmapi-key',
    fetchImpl: async (url) => {
      assert.equal(url, 'http://localhost:3001/v1/search');
      return new Response(
        JSON.stringify({
          engine: 'tavily',
          results: [{ title: 'FreeLLMAPI', url: 'https://freellmapi.co', content: 'Free LLM gateway' }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    },
  });
  assert.equal(gatewayRes.source, 'freellmapi');
  assert.equal(gatewayRes.results[0].title, 'FreeLLMAPI');

  const fallbackRes = await runWebSearch({
    query: 'node.js',
    baseUrl: 'http://localhost:3001',
    apiKey: 'freellmapi-key',
    fetchImpl: async (url) => {
      if (url.includes('/v1/search')) {
        return new Response('No search engines configured', { status: 503 });
      }
      if (url.includes('html.duckduckgo.com')) {
        return new Response(
          '<a class="result__a" href="https://nodejs.org">Node.js</a><a class="result__snippet">JS runtime</a>',
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    },
  });
  assert.equal(fallbackRes.source, 'duckduckgo');
  assert.equal(fallbackRes.results[0].url, 'https://nodejs.org/');

  const ctx = formatSearchContext('node.js', fallbackRes.results);
  assert.match(ctx, /\[1\] Node\.js/);
});

test('HTTP server serves UI, merges models, enforces chat/token limits, and streams chat with search', async () => {
  let lastChatBody = null;
  const mockFetch = async (url, opts = {}) => {
    if (url === 'http://mock-gateway:3001/v1/models') {
      return new Response(
        JSON.stringify({
          object: 'list',
          data: [{ id: 'gemini-3.5-flash', execution_status: 'ready' }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (url === 'http://mock-gateway:3001/v1/search') {
      return new Response(
        JSON.stringify({
          engine: 'brave-search',
          results: [{ title: 'Live Fact', url: 'https://example.org/fact', content: 'Verified fact' }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (url === 'http://mock-gateway:3001/v1/chat/completions') {
      lastChatBody = JSON.parse(opts.body);
      const stream = new ReadableStream({
        start(controller) {
          const enc = new TextEncoder();
          controller.enqueue(enc.encode('data: {"choices":[{"delta":{"content":"Hello "}}]}\n\n'));
          controller.enqueue(enc.encode('data: {"choices":[{"delta":{"content":"world"}}],"usage":{"prompt_tokens":10,"completion_tokens":2,"total_tokens":12}}\n\n'));
          controller.enqueue(enc.encode('data: [DONE]\n\n'));
          controller.close();
        },
      });
      return new Response(stream, {
        status: 200,
        headers: {
          'Content-Type': 'text/event-stream',
          'x-routed-via': 'google',
          'x-model': lastChatBody.model,
        },
      });
    }
    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  const server = createAppServer({
    catalogPath,
    publicDir: path.join(rootDir, 'public'),
    defaultBaseUrl: 'http://mock-gateway:3001',
    defaultApiKey: 'freellmapi-mock-key',
    fetchImpl: mockFetch,
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. Index HTML served
    const htmlRes = await fetch(`${base}/`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.match(html, /FreeLLMAPI Hub/);

    // 2. Models endpoint returns merged catalog + live status
    const modelsRes = await fetch(`${base}/api/models`);
    assert.equal(modelsRes.status, 200);
    const modelsJson = await modelsRes.json();
    assert.equal(modelsJson.connected, true);
    assert.equal(modelsJson.counts.readyModels, 1);

    // 3. Enforce chat_limit
    const limitRes = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'auto',
        messages: [{ role: 'user', content: 'hi' }],
        chat_limit: 4,
        total_chat_messages: 5,
      }),
    });
    assert.equal(limitRes.status, 400);
    const limitErr = await limitRes.json();
    assert.equal(limitErr.error.code, 'chat_limit_exceeded');

    // 4. Enforce session_token_limit
    const tokLimitRes = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'auto',
        messages: [{ role: 'user', content: 'hi' }],
        session_tokens: 50000,
        session_token_limit: 50000,
      }),
    });
    assert.equal(tokLimitRes.status, 400);
    const tokErr = await tokLimitRes.json();
    assert.equal(tokErr.error.code, 'session_token_limit_exceeded');

    // 5. Streaming chat with web_search=auto and max_tokens
    const chatRes = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'gemini-3.5-flash',
        messages: [{ role: 'user', content: 'Tell me the live fact' }],
        max_tokens: 1024,
        chat_limit: 20,
        web_search: 'auto',
        stream: true,
      }),
    });
    assert.equal(chatRes.status, 200);
    const sseText = await chatRes.text();
    assert.match(sseText, /event: meta/);
    assert.match(sseText, /Live Fact/);
    assert.match(sseText, /Hello /);
    assert.equal(lastChatBody.max_tokens, 1024);
    assert.equal(lastChatBody.messages[0].role, 'system');
    assert.match(lastChatBody.messages[0].content, /Verified fact/);

    // 6. Google grounding mode attaches google_search tool
    const groundRes = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'gemini-3.5-flash',
        messages: [{ role: 'user', content: 'Latest news?' }],
        web_search: 'google_grounding',
        stream: true,
      }),
    });
    assert.equal(groundRes.status, 200);
    await groundRes.text();
    assert.equal(lastChatBody.tools[0].function.name, 'google_search');
  } finally {
    server.close();
  }
});
