import { normalizeBaseUrl } from './catalog.mjs';

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function unwrapDuckDuckGoUrl(rawHref) {
  if (!rawHref) return '';
  try {
    const resolved = rawHref.startsWith('//') ? `https:${rawHref}` : rawHref;
    const url = new URL(resolved, 'https://duckduckgo.com');
    const uddg = url.searchParams.get('uddg');
    return uddg ? decodeURIComponent(uddg) : url.toString();
  } catch {
    return rawHref;
  }
}

export function parseDuckDuckGoHtml(html, maxResults = 5) {
  const results = [];
  const anchorRegex = /<a[^>]+class="[^"]*result__a[^"]*"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  const matches = [...html.matchAll(anchorRegex)];

  for (let i = 0; i < matches.length && results.length < maxResults; i += 1) {
    const match = matches[i];
    const startIdx = match.index + match[0].length;
    const endIdx = i + 1 < matches.length ? matches[i + 1].index : Math.min(html.length, startIdx + 2500);
    const chunk = html.slice(startIdx, endIdx);

    const snippetMatch = chunk.match(
      /<(?:a|div)[^>]+class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div)>/i,
    );

    const url = unwrapDuckDuckGoUrl(match[1]);
    const title = decodeHtmlEntities(match[2]);
    const snippet = decodeHtmlEntities(snippetMatch ? snippetMatch[1] : '');
    if (title && url && !url.includes('duckduckgo.com/y.js')) {
      results.push({ title, url, snippet });
    }
  }
  return results;
}

async function searchViaFreeLlmApi({ query, baseUrl, apiKey, maxResults, fetchImpl }) {
  if (!baseUrl || !apiKey) return null;
  const root = normalizeBaseUrl(baseUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetchImpl(`${root}/v1/search`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ query, max_results: maxResults }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = await res.json();
    const list = Array.isArray(data?.results) ? data.results : [];
    if (list.length === 0) return null;
    return {
      source: 'freellmapi',
      engine: data.engine || data.provider || 'FreeLLMAPI Search',
      query,
      results: list.slice(0, maxResults).map((item) => ({
        title: item.title || item.url || 'Result',
        url: item.url || '',
        snippet: item.content || item.snippet || '',
      })),
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function searchViaDuckDuckGo({ query, maxResults, fetchImpl }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
    const res = await fetchImpl(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'text/html',
      },
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const html = await res.text();
    // Respect anti-bot challenges without attempting to solve/bypass them.
    if (/anomaly-modal|captcha|are you a robot/i.test(html)) {
      return [];
    }
    return parseDuckDuckGoHtml(html, maxResults);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function searchViaWikipedia({ query, maxResults, fetchImpl }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&srlimit=${maxResults}&utf8=1&format=json&srsearch=${encodeURIComponent(query)}`;
    const res = await fetchImpl(url, {
      headers: { 'User-Agent': 'freellmapi-hub/1.0' },
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const data = await res.json();
    const rows = data?.query?.search || [];
    return rows.map((row) => ({
      title: row.title,
      url: `https://en.wikipedia.org/wiki/${encodeURIComponent(row.title.replace(/ /g, '_'))}`,
      snippet: decodeHtmlEntities(row.snippet),
    }));
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export async function runWebSearch({
  query,
  baseUrl = '',
  apiKey = '',
  maxResults = 5,
  fetchImpl = fetch,
}) {
  const cleanQuery = String(query || '').trim();
  if (!cleanQuery) {
    return { source: 'none', engine: 'none', query: '', results: [] };
  }

  const gatewayResult = await searchViaFreeLlmApi({
    query: cleanQuery,
    baseUrl,
    apiKey,
    maxResults,
    fetchImpl,
  });
  if (gatewayResult) {
    return gatewayResult;
  }

  const ddgResults = await searchViaDuckDuckGo({
    query: cleanQuery,
    maxResults,
    fetchImpl,
  });
  if (ddgResults.length > 0) {
    return {
      source: 'duckduckgo',
      engine: 'DuckDuckGo Web Search',
      query: cleanQuery,
      results: ddgResults,
    };
  }

  const wikiResults = await searchViaWikipedia({
    query: cleanQuery,
    maxResults,
    fetchImpl,
  });
  return {
    source: wikiResults.length > 0 ? 'wikipedia' : 'none',
    engine: wikiResults.length > 0 ? 'Wikipedia Search Fallback' : 'Unavailable',
    query: cleanQuery,
    results: wikiResults,
  };
}

export function formatSearchContext(query, results) {
  if (!Array.isArray(results) || results.length === 0) return '';
  const lines = results.map(
    (r, idx) => `[${idx + 1}] ${r.title}\nURL: ${r.url}\nSnippet: ${r.snippet || 'No snippet available.'}`,
  );
  return [
    `Web search results for "${query}" (fetched ${new Date().toISOString()}):`,
    ...lines,
    'Use these live web results where relevant and cite sources with [1], [2], etc.',
  ].join('\n\n');
}
