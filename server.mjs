import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCatalog, mergeModelsWithGateway, normalizeBaseUrl } from './lib/catalog.mjs';
import { formatSearchContext, runWebSearch } from './lib/search.mjs';
import { buildClaudeConfig } from './lib/claude-config.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

export function loadEnvFile(envPath) {
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim().replace(/^(['"])(.*)\1$/, '$2');
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

async function readJsonBody(req, maxBytes = 2 * 1024 * 1024) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) {
      throw new Error('Request payload too large');
    }
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8').trim();
  return text ? JSON.parse(text) : {};
}

function resolveGatewayCredentials(req, defaults) {
  const headerUrl = req.headers['x-freellmapi-url'];
  const headerKey = req.headers['x-freellmapi-key'];
  const rawUrl = typeof headerUrl === 'string' && headerUrl.trim() ? headerUrl : defaults.baseUrl;
  const apiKey = typeof headerKey === 'string' && headerKey.trim() ? headerKey.trim() : defaults.apiKey;
  return {
    baseUrl: rawUrl ? normalizeBaseUrl(rawUrl) : '',
    apiKey,
  };
}

async function fetchGatewayJson(url, apiKey, fetchImpl = fetch) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetchImpl(url, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      return { ok: false, status: res.status, error: text || res.statusText };
    }
    return { ok: true, data: await res.json() };
  } catch (err) {
    return { ok: false, status: 0, error: err.message };
  } finally {
    clearTimeout(timer);
  }
}

function injectSearchResultsIntoMessages(messages, searchQuery, results) {
  const contextBlock = formatSearchContext(searchQuery, results);
  if (!contextBlock) return messages;

  const cloned = messages.map((m) => ({ ...m }));
  const sysIdx = cloned.findIndex((m) => m.role === 'system');
  if (sysIdx >= 0) {
    cloned[sysIdx] = {
      ...cloned[sysIdx],
      content: `${cloned[sysIdx].content}\n\n${contextBlock}`,
    };
  } else {
    cloned.unshift({
      role: 'system',
      content: `You are a helpful AI assistant. ${contextBlock}`,
    });
  }
  return cloned;
}

function writeSseEvent(res, eventName, data) {
  if (eventName) {
    res.write(`event: ${eventName}\n`);
  }
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

export function createAppServer({
  catalogPath = path.join(__dirname, 'data', 'catalog.json'),
  publicDir = path.join(__dirname, 'public'),
  defaultBaseUrl = process.env.FREELLMAPI_URL || 'http://localhost:3001',
  defaultApiKey = process.env.FREELLMAPI_API_KEY || '',
  fetchImpl = fetch,
} = {}) {
  const catalog = loadCatalog(catalogPath);
  const defaults = {
    baseUrl: defaultBaseUrl,
    apiKey: defaultApiKey,
  };

  return http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = reqUrl.pathname;

    try {
      if (req.method === 'GET' && pathname === '/api/health') {
        return sendJson(res, 200, {
          ok: true,
          catalogVersion: catalog.version,
          counts: catalog.counts,
          defaultBaseUrl: defaults.baseUrl,
          hasDefaultKey: Boolean(defaults.apiKey && !defaults.apiKey.includes('your-unified-key')),
        });
      }

      if (req.method === 'GET' && pathname === '/api/catalog') {
        return sendJson(res, 200, catalog);
      }

      if (req.method === 'GET' && pathname === '/api/models') {
        const { baseUrl, apiKey } = resolveGatewayCredentials(req, defaults);
        let gatewayPayload = null;
        let connected = false;
        let connectionError = null;

        if (baseUrl && apiKey) {
          const live = await fetchGatewayJson(`${baseUrl}/v1/models`, apiKey, fetchImpl);
          if (live.ok) {
            gatewayPayload = live.data;
            connected = true;
          } else {
            connectionError = live.status
              ? `Gateway returned HTTP ${live.status}: ${live.error}`
              : `Could not reach ${baseUrl} (${live.error})`;
          }
        } else {
          connectionError = 'Enter your FreeLLMAPI Base URL and API Key to see live key readiness.';
        }

        const merged = mergeModelsWithGateway(catalog, gatewayPayload, connected);
        return sendJson(res, 200, {
          connected,
          connectionError,
          baseUrl,
          ...merged,
        });
      }

      if (req.method === 'GET' && pathname === '/api/usage') {
        const { baseUrl, apiKey } = resolveGatewayCredentials(req, defaults);
        if (!baseUrl || !apiKey) {
          return sendJson(res, 400, { error: 'Base URL and API Key are required' });
        }
        const [usageRes, enginesRes] = await Promise.all([
          fetchGatewayJson(`${baseUrl}/v1/usage`, apiKey, fetchImpl),
          fetchGatewayJson(`${baseUrl}/v1/search/engines`, apiKey, fetchImpl),
        ]);
        return sendJson(res, 200, {
          usage: usageRes.ok ? usageRes.data : null,
          usageError: usageRes.ok ? null : usageRes.error,
          searchEngines: enginesRes.ok ? enginesRes.data : null,
        });
      }

      if (req.method === 'POST' && pathname === '/api/search') {
        const body = await readJsonBody(req);
        const { baseUrl, apiKey } = resolveGatewayCredentials(req, defaults);
        const result = await runWebSearch({
          query: body.query,
          baseUrl,
          apiKey,
          maxResults: Math.min(10, Math.max(1, Number(body.maxResults) || 5)),
          fetchImpl,
        });
        return sendJson(res, 200, result);
      }

      if (req.method === 'POST' && pathname === '/api/claude-config') {
        const body = await readJsonBody(req);
        const { baseUrl, apiKey } = resolveGatewayCredentials(req, defaults);
        const config = buildClaudeConfig({
          baseUrl: body.baseUrl || baseUrl || defaults.baseUrl,
          apiKey: body.apiKey || apiKey || defaults.apiKey,
          model: body.model || 'auto',
          contextWindow: body.contextWindow || 1048576,
        });
        return sendJson(res, 200, config);
      }

      if (req.method === 'POST' && pathname === '/api/chat') {
        const body = await readJsonBody(req);
        const { baseUrl, apiKey } = resolveGatewayCredentials(req, defaults);
        if (!baseUrl || !apiKey) {
          return sendJson(res, 400, {
            error: {
              code: 'missing_credentials',
              message: 'Please set your FreeLLMAPI Base URL and API Key in the top bar.',
            },
          });
        }

        const rawMessages = Array.isArray(body.messages) ? body.messages : [];
        if (rawMessages.length === 0) {
          return sendJson(res, 400, {
            error: { code: 'empty_messages', message: 'At least one message is required.' },
          });
        }

        // Enforce per-chat message limit
        const chatLimit = Number(body.chat_limit);
        const totalMessagesInChat = Number(body.total_chat_messages ?? rawMessages.length);
        if (Number.isFinite(chatLimit) && chatLimit > 0 && totalMessagesInChat > chatLimit) {
          return sendJson(res, 400, {
            error: {
              code: 'chat_limit_exceeded',
              message: `Chat limit reached (${totalMessagesInChat}/${chatLimit} messages). Start a new chat or raise the limit.`,
            },
          });
        }

        // Enforce per-session token budget
        const sessionTokens = Number(body.session_tokens || 0);
        const sessionTokenLimit = Number(body.session_token_limit || 0);
        if (
          Number.isFinite(sessionTokenLimit)
          && sessionTokenLimit > 0
          && sessionTokens >= sessionTokenLimit
        ) {
          return sendJson(res, 400, {
            error: {
              code: 'session_token_limit_exceeded',
              message: `Session token limit reached (${sessionTokens.toLocaleString()} / ${sessionTokenLimit.toLocaleString()} tokens). Start a new chat or raise the limit.`,
            },
          });
        }

        const model = String(body.model || 'auto').trim() || 'auto';
        const maxTokens = Math.max(16, Math.min(1048576, Number(body.max_tokens) || 2048));
        const temperature = body.temperature !== undefined ? Number(body.temperature) : 0.7;
        const stream = body.stream !== false;
        const webSearchMode = body.web_search || 'off'; // 'off' | 'auto' | 'google_grounding'

        let searchPayload = null;
        let outgoingMessages = rawMessages;

        if (webSearchMode === 'auto') {
          const lastUserMsg = [...rawMessages].reverse().find((m) => m.role === 'user');
          const searchQuery = String(body.search_query || lastUserMsg?.content || '').trim();
          if (searchQuery) {
            searchPayload = await runWebSearch({
              query: searchQuery,
              baseUrl,
              apiKey,
              maxResults: 5,
              fetchImpl,
            });
            if (searchPayload.results.length > 0) {
              outgoingMessages = injectSearchResultsIntoMessages(
                rawMessages,
                searchPayload.query,
                searchPayload.results,
              );
            }
          }
        }

        const upstreamBody = {
          model,
          messages: outgoingMessages,
          max_tokens: maxTokens,
          temperature,
          stream,
        };

        if (webSearchMode === 'google_grounding') {
          upstreamBody.tools = [
            {
              type: 'function',
              function: {
                name: 'google_search',
                parameters: {},
              },
            },
          ];
        }

        let upstreamRes;
        try {
          upstreamRes = await fetchImpl(`${baseUrl}/v1/chat/completions`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${apiKey}`,
            },
            body: JSON.stringify(upstreamBody),
          });
        } catch (err) {
          return sendJson(res, 502, {
            error: {
              code: 'gateway_unreachable',
              message: `Could not reach FreeLLMAPI at ${baseUrl}: ${err.message}. Make sure FreeLLMAPI is running (Docker port 3001 or Desktop app port 31415).`,
            },
          });
        }

        if (!upstreamRes.ok) {
          const errText = await upstreamRes.text().catch(() => upstreamRes.statusText);
          let parsedErr;
          try {
            parsedErr = JSON.parse(errText);
          } catch {
            parsedErr = { error: { message: errText || `HTTP ${upstreamRes.status}` } };
          }
          return sendJson(res, upstreamRes.status, parsedErr);
        }

        const routedVia = upstreamRes.headers.get('x-routed-via') || '';
        const routedModel = upstreamRes.headers.get('x-model') || '';
        const routedProvider = upstreamRes.headers.get('x-provider') || '';

        if (!stream) {
          const json = await upstreamRes.json();
          return sendJson(res, 200, {
            ...json,
            search: searchPayload,
            routing: { routedVia, routedModel, routedProvider },
          });
        }

        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
        });

        writeSseEvent(res, 'meta', {
          routing: { routedVia, routedModel, routedProvider },
          search: searchPayload,
        });

        if (!upstreamRes.body) {
          res.write('data: [DONE]\n\n');
          return res.end();
        }

        const reader = upstreamRes.body.getReader();
        const decoder = new TextDecoder();
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            res.write(decoder.decode(value, { stream: true }));
          }
        } catch (err) {
          writeSseEvent(res, 'error', { message: err.message });
        } finally {
          res.end();
        }
        return;
      }

      // Serve static files from public/
      if (req.method === 'GET') {
        const cleanPath = pathname === '/' ? '/index.html' : pathname;
        const resolved = path.resolve(publicDir, `.${cleanPath}`);
        if (!resolved.startsWith(publicDir + path.sep) && resolved !== publicDir) {
          return sendJson(res, 403, { error: 'Forbidden' });
        }
        if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
          const ext = path.extname(resolved).toLowerCase();
          res.writeHead(200, {
            'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
          });
          return fs.createReadStream(resolved).pipe(res);
        }
      }

      return sendJson(res, 404, { error: 'Not found' });
    } catch (err) {
      return sendJson(res, 500, {
        error: { message: err.message || 'Internal server error' },
      });
    }
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  loadEnvFile(path.join(__dirname, '.env'));
  const port = Number(process.env.PORT || 3456);
  const server = createAppServer({
    defaultBaseUrl: process.env.FREELLMAPI_URL || 'http://localhost:3001',
    defaultApiKey: process.env.FREELLMAPI_API_KEY || '',
  });
  server.listen(port, () => {
    console.log(`FreeLLMAPI Hub UI running at http://localhost:${port}`);
  });
}
