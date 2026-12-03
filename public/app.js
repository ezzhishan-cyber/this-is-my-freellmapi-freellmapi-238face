const STORAGE_KEY = 'freellmapi_hub_state_v1';

const state = {
  baseUrl: 'http://localhost:3001',
  apiKey: '',
  connected: false,
  connectionError: null,
  platforms: [],
  models: [],
  routerEntries: [],
  searchEngines: [],
  selectedModelId: 'auto',
  providerFilter: 'all',
  sortBy: 'ready-smart',
  searchQuery: '',
  chips: {
    ready: false,
    keyless: false,
    tools: false,
    vision: false,
  },
  visibleLimit: 80,
  webSearchMode: 'auto',
  maxTokens: 2048,
  chatLimit: 20,
  historyWindow: 16,
  sessionTokenLimit: 50000,
  temperature: 0.7,
  systemPrompt: '',
  conversations: [],
  activeChatId: null,
  streaming: false,
  abortController: null,
};

const els = {
  baseUrlInput: document.getElementById('base-url-input'),
  apiKeyInput: document.getElementById('api-key-input'),
  toggleKeyVis: document.getElementById('toggle-key-visibility'),
  connectionForm: document.getElementById('connection-form'),
  connectionBadge: document.getElementById('connection-badge'),
  connectionAlert: document.getElementById('connection-alert'),
  usageText: document.getElementById('usage-text'),
  catalogStats: document.getElementById('catalog-stats'),
  modelSearch: document.getElementById('model-search'),
  providerSelect: document.getElementById('provider-select'),
  sortSelect: document.getElementById('sort-select'),
  routerList: document.getElementById('router-list'),
  modelList: document.getElementById('model-list'),
  filteredCount: document.getElementById('filtered-count'),
  loadMoreBtn: document.getElementById('load-more-models'),
  activeModelName: document.getElementById('active-model-name'),
  activeProviderBadge: document.getElementById('active-provider-badge'),
  activeStatusBadge: document.getElementById('active-status-badge'),
  activeModelMeta: document.getElementById('active-model-meta'),
  activeModelQuirk: document.getElementById('active-model-quirk'),
  chatHistorySelect: document.getElementById('chat-history-select'),
  newChatBtn: document.getElementById('new-chat-btn'),
  clearChatBtn: document.getElementById('clear-chat-btn'),
  webSearchMode: document.getElementById('web-search-mode'),
  searchEngineBadge: document.getElementById('search-engine-badge'),
  maxTokensRange: document.getElementById('max-tokens-range'),
  maxTokensInput: document.getElementById('max-tokens-input'),
  maxTokensCap: document.getElementById('max-tokens-cap'),
  chatLimitInput: document.getElementById('chat-limit-input'),
  chatLimitCounter: document.getElementById('chat-limit-counter'),
  chatLimitBar: document.getElementById('chat-limit-bar'),
  historyWindowSelect: document.getElementById('history-window-select'),
  sessionTokenLimitInput: document.getElementById('session-token-limit-input'),
  sessionTokenCounter: document.getElementById('session-token-counter'),
  sessionTokenBar: document.getElementById('session-token-bar'),
  temperatureInput: document.getElementById('temperature-input'),
  messagesContainer: document.getElementById('messages-container'),
  emptyState: document.getElementById('empty-state'),
  limitBanner: document.getElementById('limit-banner'),
  limitBannerText: document.getElementById('limit-banner-text'),
  bannerNewChat: document.getElementById('banner-new-chat'),
  bannerRaiseLimit: document.getElementById('banner-raise-limit'),
  chatForm: document.getElementById('chat-form'),
  toggleSystemPrompt: document.getElementById('toggle-system-prompt'),
  systemPromptInput: document.getElementById('system-prompt-input'),
  quickSearchBtn: document.getElementById('quick-search-btn'),
  streamStatus: document.getElementById('stream-status'),
  promptInput: document.getElementById('prompt-input'),
  sendBtn: document.getElementById('send-btn'),
  stopBtn: document.getElementById('stop-btn'),
  openClaudeModal: document.getElementById('open-claude-modal'),
  claudeModal: document.getElementById('claude-modal'),
  closeClaudeModal: document.getElementById('close-claude-modal'),
  closeClaudeBackdrop: document.getElementById('close-claude-backdrop'),
  claudeNpxCode: document.getElementById('claude-npx-code'),
  claudeSettingsCode: document.getElementById('claude-settings-code'),
  claudeBashCode: document.getElementById('claude-bash-code'),
  claudePsCode: document.getElementById('claude-ps-code'),
};

function loadPersistedState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (saved.baseUrl) state.baseUrl = saved.baseUrl;
    if (saved.apiKey) state.apiKey = saved.apiKey;
    if (saved.selectedModelId) state.selectedModelId = saved.selectedModelId;
    if (saved.webSearchMode) state.webSearchMode = saved.webSearchMode;
    if (saved.maxTokens) state.maxTokens = Number(saved.maxTokens);
    if (saved.chatLimit) state.chatLimit = Number(saved.chatLimit);
    if (saved.historyWindow !== undefined) state.historyWindow = Number(saved.historyWindow);
    if (saved.sessionTokenLimit !== undefined) state.sessionTokenLimit = Number(saved.sessionTokenLimit);
    if (saved.temperature !== undefined) state.temperature = Number(saved.temperature);
    if (saved.systemPrompt) state.systemPrompt = saved.systemPrompt;
    if (Array.isArray(saved.conversations)) state.conversations = saved.conversations;
    if (saved.activeChatId) state.activeChatId = saved.activeChatId;
  } catch {
    // Ignore malformed localStorage
  }
}

function saveState() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        baseUrl: state.baseUrl,
        apiKey: state.apiKey,
        selectedModelId: state.selectedModelId,
        webSearchMode: state.webSearchMode,
        maxTokens: state.maxTokens,
        chatLimit: state.chatLimit,
        historyWindow: state.historyWindow,
        sessionTokenLimit: state.sessionTokenLimit,
        temperature: state.temperature,
        systemPrompt: state.systemPrompt,
        conversations: state.conversations.slice(0, 30),
        activeChatId: state.activeChatId,
      }),
    );
  } catch {
    // Ignore storage quota errors
  }
}

function gatewayHeaders() {
  const headers = { 'Content-Type': 'application/json' };
  if (state.baseUrl) headers['x-freellmapi-url'] = state.baseUrl;
  if (state.apiKey) headers['x-freellmapi-key'] = state.apiKey;
  return headers;
}

function createNewConversation() {
  const id = `chat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const chat = {
    id,
    title: 'New Chat',
    messages: [],
    totalTokens: 0,
    createdAt: Date.now(),
  };
  state.conversations.unshift(chat);
  state.activeChatId = id;
  saveState();
  return chat;
}

function getActiveChat() {
  let chat = state.conversations.find((c) => c.id === state.activeChatId);
  if (!chat) {
    chat = state.conversations[0] || createNewConversation();
    state.activeChatId = chat.id;
  }
  return chat;
}

function formatNumber(n) {
  if (n == null) return '—';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n % 1_000 === 0 ? 0 : 1)}K`;
  return String(n);
}

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderMarkdown(raw) {
  const text = String(raw || '');
  const codeBlocks = [];
  let safe = text.replace(/```([\w-]*)\n([\s\S]*?)```/g, (_, lang, code) => {
    const idx = codeBlocks.length;
    codeBlocks.push(`<pre><code class="lang-${escapeHtml(lang)}">${escapeHtml(code.trimEnd())}</code></pre>`);
    return `\u0000CODEBLOCK${idx}\u0000`;
  });

  safe = escapeHtml(safe);
  safe = safe.replace(/`([^`\n]+)`/g, '<code>$1</code>');
  safe = safe.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  safe = safe.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');

  const paragraphs = safe
    .split(/\n{2,}/)
    .map((block) => {
      if (block.includes('\u0000CODEBLOCK')) return block;
      return `<p>${block.replace(/\n/g, '<br />')}</p>`;
    })
    .join('');

  return paragraphs.replace(/\u0000CODEBLOCK(\d+)\u0000/g, (_, idx) => codeBlocks[Number(idx)] || '');
}

function statusBadgeInfo(status, keyless) {
  if (status === 'ready') return { label: 'Ready', cls: 'badge-ok' };
  if (status === 'exhausted') return { label: 'Exhausted', cls: 'badge-err' };
  if (status === 'needsKey') return { label: 'Needs Key', cls: 'badge-warn' };
  if (status === 'router') return { label: 'Router', cls: 'badge-accent' };
  if (keyless) return { label: 'Keyless', cls: 'badge-info' };
  return { label: 'Catalog', cls: 'badge-muted' };
}

function findModel(id) {
  return (
    state.routerEntries.find((r) => r.id === id)
    || state.models.find((m) => m.id === id)
    || state.routerEntries[0]
  );
}

function renderProviderSelect() {
  const current = state.providerFilter;
  els.providerSelect.innerHTML = `<option value="all">All Providers (${state.platforms.length})</option>`;
  for (const p of state.platforms) {
    const opt = document.createElement('option');
    opt.value = p.id;
    const readySuffix = p.readyCount > 0 ? ` · ${p.readyCount} ready` : '';
    opt.textContent = `${p.name} (${p.modelCount}${readySuffix})`;
    els.providerSelect.appendChild(opt);
  }
  els.providerSelect.value = current;
}

function getFilteredModels() {
  const q = state.searchQuery.trim().toLowerCase();
  let list = state.models.filter((m) => {
    if (state.providerFilter !== 'all' && m.platform !== state.providerFilter) return false;
    if (state.chips.ready && m.executionStatus !== 'ready') return false;
    if (state.chips.keyless && !m.keyless) return false;
    if (state.chips.tools && !m.supportsTools) return false;
    if (state.chips.vision && !m.supportsVision) return false;
    if (q) {
      const hay = `${m.displayName} ${m.modelId} ${m.platformName} ${m.platform}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const statusOrder = { ready: 0, exhausted: 1, needsKey: 2, catalogOnly: 3, catalog: 4 };
  list = [...list].sort((a, b) => {
    if (state.sortBy === 'ready-smart') {
      const sa = statusOrder[a.executionStatus] ?? 5;
      const sb = statusOrder[b.executionStatus] ?? 5;
      if (sa !== sb) return sa - sb;
      return (a.intelligenceRank ?? 999) - (b.intelligenceRank ?? 999);
    }
    if (state.sortBy === 'smart') return (a.intelligenceRank ?? 999) - (b.intelligenceRank ?? 999);
    if (state.sortBy === 'fast') return (a.speedRank ?? 999) - (b.speedRank ?? 999);
    if (state.sortBy === 'context') return (b.contextWindow ?? 0) - (a.contextWindow ?? 0);
    return a.displayName.localeCompare(b.displayName);
  });

  return list;
}

function createModelCard(model, compact = false) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `model-card${model.id === state.selectedModelId ? ' selected' : ''}`;
  const st = statusBadgeInfo(model.executionStatus, model.keyless);

  if (compact) {
    btn.innerHTML = `
      <div class="model-card-top">
        <span class="model-name">${escapeHtml(model.id)}</span>
        <span class="badge ${st.cls}">${st.label}</span>
      </div>
      <div class="muted-small">${escapeHtml(model.displayName)}</div>
    `;
  } else {
    const limits = [];
    if (model.contextWindow) limits.push(`Ctx ${formatNumber(model.contextWindow)}`);
    if (model.limits?.rpm) limits.push(`${model.limits.rpm} RPM`);
    if (model.limits?.rpd) limits.push(`${model.limits.rpd} RPD`);
    if (model.monthlyTokenBudget) limits.push(model.monthlyTokenBudget);
    if (model.supportsTools) limits.push('Tools');
    if (model.supportsVision) limits.push('Vision');

    btn.innerHTML = `
      <div class="model-card-top">
        <span class="model-name">${escapeHtml(model.displayName)}</span>
        <span class="badge ${st.cls}">${st.label}</span>
      </div>
      <div class="model-id-sub">${escapeHtml(model.platformName)} · ${escapeHtml(model.modelId)}</div>
      <div class="model-card-meta">${limits.map((l) => `<span>${escapeHtml(l)}</span>`).join(' · ')}</div>
    `;
  }

  btn.addEventListener('click', () => {
    state.selectedModelId = model.id;
    saveState();
    renderModels();
    renderActiveModelBanner();
  });
  return btn;
}

function renderModels() {
  els.routerList.innerHTML = '';
  for (const r of state.routerEntries) {
    els.routerList.appendChild(createModelCard(r, true));
  }

  const filtered = getFilteredModels();
  els.filteredCount.textContent = `${filtered.length} shown`;
  els.modelList.innerHTML = '';

  const slice = filtered.slice(0, state.visibleLimit);
  for (const m of slice) {
    els.modelList.appendChild(createModelCard(m, false));
  }

  if (filtered.length > state.visibleLimit) {
    els.loadMoreBtn.classList.remove('hidden');
    els.loadMoreBtn.textContent = `Show More (${filtered.length - state.visibleLimit} remaining)`;
  } else {
    els.loadMoreBtn.classList.add('hidden');
  }
}

function renderActiveModelBanner() {
  const m = findModel(state.selectedModelId);
  if (!m) return;

  els.activeModelName.textContent = m.displayName || m.id;
  els.activeProviderBadge.textContent = m.platformName || m.platform;
  const st = statusBadgeInfo(m.executionStatus, m.keyless);
  els.activeStatusBadge.textContent = st.label;
  els.activeStatusBadge.className = `badge ${st.cls}`;

  const parts = [`Model ID: ${m.id}`];
  if (m.contextWindow) parts.push(`Context: ${m.contextWindow.toLocaleString()} tokens`);
  if (m.limits?.rpm) parts.push(`RPM: ${m.limits.rpm}`);
  if (m.limits?.rpd) parts.push(`RPD: ${m.limits.rpd}`);
  if (m.limits?.tpm) parts.push(`TPM: ${formatNumber(m.limits.tpm)}`);
  if (m.monthlyTokenBudget) parts.push(`Monthly Quota: ${m.monthlyTokenBudget}`);
  els.activeModelMeta.textContent = parts.join(' · ');

  const cap = Math.max(1024, m.maxOutputTokens || Math.min(m.contextWindow || 32768, 32768));
  els.maxTokensRange.max = String(cap);
  els.maxTokensCap.textContent = `Cap: ${cap.toLocaleString()}`;
  if (state.maxTokens > cap) {
    state.maxTokens = cap;
    els.maxTokensInput.value = String(cap);
    els.maxTokensRange.value = String(cap);
  }

  if (Array.isArray(m.quirks) && m.quirks.length > 0) {
    els.activeModelQuirk.textContent = `${m.quirks[0].title}: ${m.quirks[0].body}`;
    els.activeModelQuirk.classList.remove('hidden');
  } else {
    els.activeModelQuirk.classList.add('hidden');
  }
}

function renderChatHistorySelect() {
  els.chatHistorySelect.innerHTML = '';
  for (const chat of state.conversations) {
    const opt = document.createElement('option');
    opt.value = chat.id;
    opt.textContent = `${chat.title} (${chat.messages.length})`;
    els.chatHistorySelect.appendChild(opt);
  }
  els.chatHistorySelect.value = state.activeChatId;
}

function renderLimitsUI() {
  const chat = getActiveChat();
  const msgCount = chat.messages.length;
  const msgLimit = Math.max(2, Number(state.chatLimit) || 20);
  const msgPct = Math.min(100, Math.round((msgCount / msgLimit) * 100));

  els.chatLimitCounter.textContent = `${msgCount} / ${msgLimit} msgs`;
  els.chatLimitBar.style.width = `${msgPct}%`;
  els.chatLimitBar.className = `progress-fill${msgPct >= 100 ? ' danger' : msgPct >= 80 ? ' warn' : ''}`;

  const tokCount = chat.totalTokens || 0;
  const tokLimit = Math.max(0, Number(state.sessionTokenLimit) || 0);
  if (tokLimit > 0) {
    const tokPct = Math.min(100, Math.round((tokCount / tokLimit) * 100));
    els.sessionTokenCounter.textContent = `${tokCount.toLocaleString()} / ${tokLimit.toLocaleString()}`;
    els.sessionTokenBar.style.width = `${tokPct}%`;
    els.sessionTokenBar.className = `progress-fill${tokPct >= 100 ? ' danger' : tokPct >= 80 ? ' warn' : ''}`;
  } else {
    els.sessionTokenCounter.textContent = `${tokCount.toLocaleString()} / ∞`;
    els.sessionTokenBar.style.width = '0%';
    els.sessionTokenBar.className = 'progress-fill';
  }

  const msgLimitReached = msgCount >= msgLimit;
  const tokLimitReached = tokLimit > 0 && tokCount >= tokLimit;
  if (msgLimitReached || tokLimitReached) {
    els.limitBanner.classList.remove('hidden');
    els.limitBannerText.textContent = msgLimitReached
      ? `Chat message limit reached (${msgCount}/${msgLimit} messages).`
      : `Session token limit reached (${tokCount.toLocaleString()}/${tokLimit.toLocaleString()} tokens).`;
    els.sendBtn.disabled = true;
  } else {
    els.limitBanner.classList.add('hidden');
    els.sendBtn.disabled = state.streaming;
  }
}

function renderSourcesBlock(search) {
  if (!search || !Array.isArray(search.results) || search.results.length === 0) return null;
  const details = document.createElement('details');
  details.className = 'search-sources';
  details.open = true;
  const cards = search.results
    .map(
      (r, idx) => `
      <a class="source-card" href="${escapeHtml(r.url)}" target="_blank" rel="noopener noreferrer">
        <div class="source-title">[${idx + 1}] ${escapeHtml(r.title)}</div>
        <div class="source-snippet">${escapeHtml(r.snippet || r.url)}</div>
      </a>`,
    )
    .join('');

  details.innerHTML = `
    <summary>🌐 Web Sources (${search.results.length}) via ${escapeHtml(search.engine || search.source)}</summary>
    <div class="sources-grid">${cards}</div>
  `;
  return details;
}

function renderMessages() {
  const chat = getActiveChat();
  els.messagesContainer.innerHTML = '';

  if (chat.messages.length === 0) {
    els.messagesContainer.appendChild(els.emptyState);
    els.emptyState.classList.remove('hidden');
    renderLimitsUI();
    return;
  }

  for (const msg of chat.messages) {
    const card = document.createElement('article');
    card.className = `msg msg-${msg.role === 'user' ? 'user' : 'assistant'}`;

    const header = document.createElement('div');
    header.className = 'msg-role';
    header.innerHTML = `
      <span>${msg.role === 'user' ? 'You' : escapeHtml(msg.modelLabel || 'Assistant')}</span>
      <span>${new Date(msg.ts || Date.now()).toLocaleTimeString()}</span>
    `;
    card.appendChild(header);

    if (msg.search) {
      const sourcesEl = renderSourcesBlock(msg.search);
      if (sourcesEl) card.appendChild(sourcesEl);
    }

    const body = document.createElement('div');
    body.className = 'msg-body';
    body.innerHTML = msg.role === 'user'
      ? `<p>${escapeHtml(msg.content).replace(/\n/g, '<br />')}</p>`
      : renderMarkdown(msg.content || (state.streaming ? 'Thinking...' : ''));
    card.appendChild(body);

    if (msg.meta) {
      const footer = document.createElement('div');
      footer.className = 'msg-footer';
      const bits = [];
      if (msg.meta.routedModel || msg.meta.routedVia) {
        bits.push(`Routed: ${msg.meta.routedProvider ? `${msg.meta.routedProvider} / ` : ''}${msg.meta.routedModel || msg.meta.routedVia}`);
      }
      if (msg.meta.usage?.total_tokens) {
        bits.push(
          `Tokens: ${msg.meta.usage.prompt_tokens ?? '?'} in + ${msg.meta.usage.completion_tokens ?? '?'} out = ${msg.meta.usage.total_tokens} total`,
        );
      }
      if (bits.length > 0) {
        footer.textContent = bits.join(' · ');
        card.appendChild(footer);
      }
    }

    els.messagesContainer.appendChild(card);
  }

  els.messagesContainer.scrollTop = els.messagesContainer.scrollHeight;
  renderLimitsUI();
}

async function refreshModelsAndUsage() {
  els.connectionBadge.textContent = 'Syncing...';
  els.connectionBadge.className = 'badge badge-muted';

  try {
    const res = await fetch('/api/models', { headers: gatewayHeaders() });
    const data = await res.json();

    state.connected = Boolean(data.connected);
    state.connectionError = data.connectionError || null;
    state.platforms = data.platforms || [];
    state.models = data.models || [];
    state.routerEntries = data.routerEntries || [];
    state.searchEngines = data.searchEngines || [];

    if (state.connected) {
      els.connectionBadge.textContent = `Connected (${data.counts?.readyModels || 0} ready)`;
      els.connectionBadge.className = 'badge badge-ok';
      els.connectionAlert.classList.add('hidden');
    } else {
      els.connectionBadge.textContent = 'Catalog Mode (Gateway Offline)';
      els.connectionBadge.className = 'badge badge-warn';
      els.connectionAlert.textContent = `${state.connectionError} — Showing all ${data.counts?.platforms || 0} providers and ${data.counts?.models || 0} catalog models.`;
      els.connectionAlert.classList.remove('hidden');
    }

    els.catalogStats.textContent = `${data.counts?.platforms || 0} providers · ${data.counts?.models || 0} models`;
    renderProviderSelect();
    renderModels();
    renderActiveModelBanner();
  } catch (err) {
    els.connectionBadge.textContent = 'Error';
    els.connectionBadge.className = 'badge badge-err';
    els.connectionAlert.textContent = err.message;
    els.connectionAlert.classList.remove('hidden');
  }

  // Fetch usage & search engines if credentials exist
  if (state.baseUrl && state.apiKey) {
    try {
      const usageRes = await fetch('/api/usage', { headers: gatewayHeaders() });
      if (usageRes.ok) {
        const u = await usageRes.json();
        if (u.usage) {
          els.usageText.textContent = `${u.usage.requests ?? 0} reqs · ${formatNumber(u.usage.tokens ?? 0)} tokens`;
        }
        const activeEngines = u.searchEngines?.engines?.filter((e) => e.usable || e.enabled) || [];
        if (activeEngines.length > 0) {
          els.searchEngineBadge.textContent = `${activeEngines.length} gateway engine(s)`;
        }
      }
    } catch {
      // Non-fatal
    }
  }
}

async function sendMessage(promptText) {
  const content = String(promptText || '').trim();
  if (!content || state.streaming) return;

  const chat = getActiveChat();
  const msgLimit = Math.max(2, Number(state.chatLimit) || 20);
  if (chat.messages.length >= msgLimit) {
    renderLimitsUI();
    return;
  }

  if (chat.messages.length === 0) {
    chat.title = content.slice(0, 42) + (content.length > 42 ? '…' : '');
    renderChatHistorySelect();
  }

  chat.messages.push({ role: 'user', content, ts: Date.now() });

  // Build windowed history sent to model
  const historySlice = state.historyWindow > 0
    ? chat.messages.slice(-state.historyWindow)
    : chat.messages;
  const apiMessages = historySlice.map((m) => ({ role: m.role, content: m.content }));
  if (state.systemPrompt.trim()) {
    apiMessages.unshift({ role: 'system', content: state.systemPrompt.trim() });
  }

  const assistantMsg = {
    role: 'assistant',
    content: '',
    modelLabel: state.selectedModelId,
    ts: Date.now(),
    search: null,
    meta: {},
  };
  chat.messages.push(assistantMsg);
  renderMessages();

  state.streaming = true;
  state.abortController = new AbortController();
  els.sendBtn.classList.add('hidden');
  els.stopBtn.classList.remove('hidden');
  els.streamStatus.textContent = state.webSearchMode === 'auto'
    ? 'Searching the web & streaming reply...'
    : 'Streaming reply...';

  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: gatewayHeaders(),
      signal: state.abortController.signal,
      body: JSON.stringify({
        model: state.selectedModelId,
        messages: apiMessages,
        max_tokens: state.maxTokens,
        temperature: state.temperature,
        chat_limit: state.chatLimit,
        total_chat_messages: chat.messages.length - 1,
        session_tokens: chat.totalTokens || 0,
        session_token_limit: state.sessionTokenLimit,
        web_search: state.webSearchMode,
        stream: true,
      }),
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({ error: { message: res.statusText } }));
      throw new Error(errData?.error?.message || `HTTP ${res.status}`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let currentEvent = null;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || '';

      for (const line of lines) {
        if (line.startsWith('event:')) {
          currentEvent = line.slice(6).trim();
          continue;
        }
        if (!line.startsWith('data:')) continue;
        const rawData = line.slice(5).trim();
        if (!rawData || rawData === '[DONE]') {
          currentEvent = null;
          continue;
        }
        try {
          const parsed = JSON.parse(rawData);
          if (currentEvent === 'meta') {
            if (parsed.search) assistantMsg.search = parsed.search;
            if (parsed.routing) assistantMsg.meta = { ...assistantMsg.meta, ...parsed.routing };
            currentEvent = null;
            renderMessages();
            continue;
          }
          if (currentEvent === 'error') {
            throw new Error(parsed.message || 'Stream error');
          }
          currentEvent = null;

          const delta = parsed?.choices?.[0]?.delta?.content;
          if (typeof delta === 'string') {
            assistantMsg.content += delta;
            renderMessages();
          } else if (parsed?.choices?.[0]?.message?.content && !assistantMsg.content) {
            assistantMsg.content = parsed.choices[0].message.content;
            renderMessages();
          }

          if (parsed?.usage) {
            assistantMsg.meta.usage = parsed.usage;
          }
          if (parsed?.model) {
            assistantMsg.meta.routedModel = parsed.model;
          }
        } catch (parseErr) {
          if (parseErr.message && currentEvent === 'error') throw parseErr;
        }
      }
    }

    // Estimate tokens if provider didn't return usage
    if (!assistantMsg.meta.usage?.total_tokens) {
      const approxOut = Math.max(1, Math.ceil(assistantMsg.content.length / 4));
      const approxIn = Math.max(1, Math.ceil(content.length / 4));
      assistantMsg.meta.usage = {
        prompt_tokens: approxIn,
        completion_tokens: approxOut,
        total_tokens: approxIn + approxOut,
      };
    }
    chat.totalTokens = (chat.totalTokens || 0) + (assistantMsg.meta.usage.total_tokens || 0);
  } catch (err) {
    if (err.name === 'AbortError') {
      assistantMsg.content += '\n\n_[Stopped by user]_';
    } else {
      assistantMsg.content = `**Error:** ${err.message}`;
    }
  } finally {
    state.streaming = false;
    state.abortController = null;
    els.sendBtn.classList.remove('hidden');
    els.stopBtn.classList.add('hidden');
    els.streamStatus.textContent = '';
    saveState();
    renderChatHistorySelect();
    renderMessages();
  }
}

async function openClaudeSetupModal() {
  els.claudeModal.classList.remove('hidden');
  try {
    const res = await fetch('/api/claude-config', {
      method: 'POST',
      headers: gatewayHeaders(),
      body: JSON.stringify({
        baseUrl: state.baseUrl,
        apiKey: state.apiKey,
        model: state.selectedModelId,
        contextWindow: findModel(state.selectedModelId)?.contextWindow || 1048576,
      }),
    });
    const cfg = await res.json();
    els.claudeNpxCode.textContent = cfg.npxCommand;
    els.claudeSettingsCode.textContent = JSON.stringify(cfg.settingsJson, null, 2);
    els.claudeBashCode.textContent = cfg.bashCommands;
    els.claudePsCode.textContent = cfg.powershellCommands;
  } catch (err) {
    els.claudeSettingsCode.textContent = `Failed to generate config: ${err.message}`;
  }
}

function bindEvents() {
  els.connectionForm.addEventListener('submit', (e) => {
    e.preventDefault();
    state.baseUrl = els.baseUrlInput.value.trim() || 'http://localhost:3001';
    state.apiKey = els.apiKeyInput.value.trim();
    saveState();
    refreshModelsAndUsage();
  });

  document.querySelectorAll('.chip-btn[data-url]').forEach((btn) => {
    btn.addEventListener('click', () => {
      els.baseUrlInput.value = btn.dataset.url;
      state.baseUrl = btn.dataset.url;
      saveState();
      refreshModelsAndUsage();
    });
  });

  els.toggleKeyVis.addEventListener('click', () => {
    els.apiKeyInput.type = els.apiKeyInput.type === 'password' ? 'text' : 'password';
  });

  els.modelSearch.addEventListener('input', () => {
    state.searchQuery = els.modelSearch.value;
    state.visibleLimit = 80;
    renderModels();
  });

  els.providerSelect.addEventListener('change', () => {
    state.providerFilter = els.providerSelect.value;
    state.visibleLimit = 80;
    renderModels();
  });

  els.sortSelect.addEventListener('change', () => {
    state.sortBy = els.sortSelect.value;
    renderModels();
  });

  document.querySelectorAll('.filter-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const key = chip.dataset.filter;
      state.chips[key] = !state.chips[key];
      chip.classList.toggle('active', state.chips[key]);
      state.visibleLimit = 80;
      renderModels();
    });
  });

  els.loadMoreBtn.addEventListener('click', () => {
    state.visibleLimit += 100;
    renderModels();
  });

  els.webSearchMode.addEventListener('change', () => {
    state.webSearchMode = els.webSearchMode.value;
    saveState();
  });

  els.maxTokensRange.addEventListener('input', () => {
    state.maxTokens = Number(els.maxTokensRange.value);
    els.maxTokensInput.value = String(state.maxTokens);
    saveState();
  });

  els.maxTokensInput.addEventListener('change', () => {
    const val = Math.max(16, Number(els.maxTokensInput.value) || 2048);
    state.maxTokens = val;
    els.maxTokensRange.value = String(Math.min(Number(els.maxTokensRange.max), val));
    saveState();
  });

  document.querySelectorAll('.mini-btn[data-tokens]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const val = btn.dataset.tokens === 'max'
        ? Number(els.maxTokensRange.max)
        : Number(btn.dataset.tokens);
      state.maxTokens = val;
      els.maxTokensInput.value = String(val);
      els.maxTokensRange.value = String(Math.min(Number(els.maxTokensRange.max), val));
      saveState();
    });
  });

  els.chatLimitInput.addEventListener('change', () => {
    state.chatLimit = Math.max(2, Number(els.chatLimitInput.value) || 20);
    els.chatLimitInput.value = String(state.chatLimit);
    saveState();
    renderLimitsUI();
  });

  els.historyWindowSelect.addEventListener('change', () => {
    state.historyWindow = Number(els.historyWindowSelect.value);
    saveState();
  });

  els.sessionTokenLimitInput.addEventListener('change', () => {
    state.sessionTokenLimit = Math.max(0, Number(els.sessionTokenLimitInput.value) || 0);
    els.sessionTokenLimitInput.value = String(state.sessionTokenLimit);
    saveState();
    renderLimitsUI();
  });

  els.temperatureInput.addEventListener('change', () => {
    state.temperature = Math.max(0, Math.min(2, Number(els.temperatureInput.value) || 0.7));
    saveState();
  });

  els.newChatBtn.addEventListener('click', () => {
    createNewConversation();
    renderChatHistorySelect();
    renderMessages();
  });

  els.bannerNewChat.addEventListener('click', () => {
    createNewConversation();
    renderChatHistorySelect();
    renderMessages();
  });

  els.bannerRaiseLimit.addEventListener('click', () => {
    state.chatLimit = Math.max(state.chatLimit * 2, getActiveChat().messages.length + 10);
    els.chatLimitInput.value = String(state.chatLimit);
    if (state.sessionTokenLimit > 0 && getActiveChat().totalTokens >= state.sessionTokenLimit) {
      state.sessionTokenLimit *= 2;
      els.sessionTokenLimitInput.value = String(state.sessionTokenLimit);
    }
    saveState();
    renderLimitsUI();
  });

  els.clearChatBtn.addEventListener('click', () => {
    state.conversations = state.conversations.filter((c) => c.id !== state.activeChatId);
    if (state.conversations.length === 0) createNewConversation();
    else state.activeChatId = state.conversations[0].id;
    saveState();
    renderChatHistorySelect();
    renderMessages();
  });

  els.chatHistorySelect.addEventListener('change', () => {
    state.activeChatId = els.chatHistorySelect.value;
    saveState();
    renderMessages();
  });

  els.toggleSystemPrompt.addEventListener('click', () => {
    els.systemPromptInput.classList.toggle('hidden');
  });

  els.systemPromptInput.addEventListener('input', () => {
    state.systemPrompt = els.systemPromptInput.value;
    saveState();
  });

  els.quickSearchBtn.addEventListener('click', async () => {
    const q = els.promptInput.value.trim() || window.prompt('Search the web for:');
    if (!q) return;
    els.streamStatus.textContent = 'Running web search...';
    try {
      const res = await fetch('/api/search', {
        method: 'POST',
        headers: gatewayHeaders(),
        body: JSON.stringify({ query: q, maxResults: 5 }),
      });
      const data = await res.json();
      const chat = getActiveChat();
      chat.messages.push({
        role: 'assistant',
        modelLabel: 'Web Search',
        content: data.results?.length
          ? `Found **${data.results.length}** web results for _"${q}"_:`
          : `No live results returned for _"${q}"_.`,
        search: data,
        ts: Date.now(),
      });
      saveState();
      renderMessages();
    } finally {
      els.streamStatus.textContent = '';
    }
  });

  els.chatForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const txt = els.promptInput.value;
    if (!txt.trim()) return;
    els.promptInput.value = '';
    sendMessage(txt);
  });

  els.promptInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      els.chatForm.requestSubmit();
    }
  });

  els.stopBtn.addEventListener('click', () => {
    state.abortController?.abort();
  });

  document.querySelectorAll('.starter-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      sendMessage(btn.dataset.prompt);
    });
  });

  els.openClaudeModal.addEventListener('click', openClaudeSetupModal);
  els.closeClaudeModal.addEventListener('click', () => els.claudeModal.classList.add('hidden'));
  els.closeClaudeBackdrop.addEventListener('click', () => els.claudeModal.classList.add('hidden'));

  document.querySelectorAll('.copy-target').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const target = document.getElementById(btn.dataset.copy);
      if (!target) return;
      await navigator.clipboard.writeText(target.textContent || '');
      const prev = btn.textContent;
      btn.textContent = 'Copied!';
      setTimeout(() => { btn.textContent = prev; }, 1400);
    });
  });
}

async function init() {
  loadPersistedState();

  try {
    const health = await fetch('/api/health').then((r) => r.json());
    if (!localStorage.getItem(STORAGE_KEY) && health.defaultBaseUrl) {
      state.baseUrl = health.defaultBaseUrl;
    }
  } catch {
    // Non-fatal
  }

  els.baseUrlInput.value = state.baseUrl;
  els.apiKeyInput.value = state.apiKey;
  els.webSearchMode.value = state.webSearchMode;
  els.maxTokensInput.value = String(state.maxTokens);
  els.maxTokensRange.value = String(state.maxTokens);
  els.chatLimitInput.value = String(state.chatLimit);
  els.historyWindowSelect.value = String(state.historyWindow);
  els.sessionTokenLimitInput.value = String(state.sessionTokenLimit);
  els.temperatureInput.value = String(state.temperature);
  els.systemPromptInput.value = state.systemPrompt;

  getActiveChat();
  bindEvents();
  renderChatHistorySelect();
  renderMessages();
  await refreshModelsAndUsage();
}

init();
