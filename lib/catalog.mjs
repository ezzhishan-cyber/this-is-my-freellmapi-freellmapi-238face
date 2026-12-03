import fs from 'node:fs';

export const ROUTER_PRESETS = [
  {
    id: 'auto',
    displayName: 'Auto (Active Fallback Chain)',
    platform: 'router',
    platformName: 'FreeLLMAPI Router',
    description: 'Uses your active FreeLLMAPI fallback chain with automatic 429 failover.',
    sizeLabel: 'Router',
    contextWindow: 128000,
    supportsTools: true,
    supportsVision: true,
  },
  {
    id: 'auto:smart',
    displayName: 'Auto: Smartest',
    platform: 'router',
    platformName: 'FreeLLMAPI Router',
    description: 'Ranks all enabled models by intelligenceRank.',
    sizeLabel: 'Router',
    contextWindow: 128000,
    supportsTools: true,
    supportsVision: true,
  },
  {
    id: 'auto:fast',
    displayName: 'Auto: Fastest',
    platform: 'router',
    platformName: 'FreeLLMAPI Router',
    description: 'Ranks all enabled models by throughput and time-to-first-byte.',
    sizeLabel: 'Router',
    contextWindow: 128000,
    supportsTools: true,
    supportsVision: false,
  },
  {
    id: 'auto:reliable',
    displayName: 'Auto: Most Reliable',
    platform: 'router',
    platformName: 'FreeLLMAPI Router',
    description: 'Favors recent success rate across your pool.',
    sizeLabel: 'Router',
    contextWindow: 128000,
    supportsTools: true,
    supportsVision: false,
  },
  {
    id: 'auto:balanced',
    displayName: 'Auto: Balanced',
    platform: 'router',
    platformName: 'FreeLLMAPI Router',
    description: 'Blends reliability, speed, and intelligence.',
    sizeLabel: 'Router',
    contextWindow: 128000,
    supportsTools: true,
    supportsVision: true,
  },
  {
    id: 'fusion',
    displayName: 'Fusion (Multi-Model Synthesis)',
    platform: 'router',
    platformName: 'FreeLLMAPI Router',
    description: 'Combines responses from multiple pool models into one synthesized reply.',
    sizeLabel: 'Router',
    contextWindow: 128000,
    supportsTools: false,
    supportsVision: false,
  },
];

export function loadCatalog(catalogPath) {
  const raw = fs.readFileSync(catalogPath, 'utf8');
  return JSON.parse(raw);
}

export function normalizeBaseUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid FreeLLMAPI URL: "${trimmed}"`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('FreeLLMAPI URL must use http:// or https://');
  }
  return trimmed.replace(/\/+$/, '').replace(/\/v1$/i, '');
}

function isKeylessModel(model) {
  if (!model) return false;
  if (Array.isArray(model.quirks) && model.quirks.some((q) => q.slug === 'keyless-anonymous')) {
    return true;
  }
  return false;
}

export function mergeModelsWithGateway(catalog, gatewayPayload, gatewayConnected = false) {
  const platformNameById = new Map(
    (catalog.platforms || []).map((p) => [p.id, p.name]),
  );

  const liveById = new Map();
  const gatewayItems = Array.isArray(gatewayPayload?.data) ? gatewayPayload.data : [];
  for (const item of gatewayItems) {
    if (item && typeof item.id === 'string') {
      liveById.set(item.id, item);
    }
  }

  const seenIds = new Set();
  const models = [];

  for (const catModel of catalog.models || []) {
    const live = liveById.get(catModel.modelId);
    seenIds.add(catModel.modelId);
    const platformName = platformNameById.get(catModel.platform) || catModel.platform;

    models.push({
      id: catModel.modelId,
      modelId: catModel.modelId,
      displayName: catModel.displayName || catModel.modelId,
      platform: catModel.platform,
      platformName,
      intelligenceRank: catModel.intelligenceRank ?? 999,
      speedRank: catModel.speedRank ?? 999,
      sizeLabel: catModel.sizeLabel || 'Standard',
      limits: catModel.limits || { rpm: null, rpd: null, tpm: null, tpd: null },
      monthlyTokenBudget: catModel.monthlyTokenBudget || null,
      contextWindow: live?.context_window || catModel.contextWindow || 32768,
      maxOutputTokens: live?.max_output_tokens || Math.min(catModel.contextWindow || 32768, 16384),
      supportsVision: Boolean(catModel.supportsVision ?? live?.supports_vision),
      supportsTools: Boolean(catModel.supportsTools ?? live?.supports_tools),
      keyless: isKeylessModel(catModel),
      quirks: Array.isArray(catModel.quirks) ? catModel.quirks : [],
      executionStatus: live?.execution_status || (gatewayConnected ? 'catalogOnly' : 'catalog'),
      inLiveGateway: Boolean(live),
    });
  }

  const routerIds = new Set(ROUTER_PRESETS.map((r) => r.id));
  const routerEntries = ROUTER_PRESETS.map((preset) => {
    const live = liveById.get(preset.id);
    return {
      ...preset,
      executionStatus: live?.execution_status || (gatewayConnected ? 'ready' : 'router'),
      inLiveGateway: Boolean(live),
    };
  });

  // Add any custom or newly released models returned by the user's live gateway
  for (const [id, live] of liveById.entries()) {
    if (seenIds.has(id) || routerIds.has(id)) continue;
    const platform = live.platform || live.provider || live.owned_by || 'custom';
    if (platform !== 'custom' && !platformNameById.has(platform)) {
      platformNameById.set(platform, platform);
    }
    models.push({
      id,
      modelId: id,
      displayName: live.display_name || id,
      platform,
      platformName: platformNameById.get(platform) || platform,
      intelligenceRank: 500,
      speedRank: 500,
      sizeLabel: id.startsWith('claude-') ? 'Alias' : 'Gateway',
      limits: { rpm: null, rpd: null, tpm: null, tpd: null },
      monthlyTokenBudget: null,
      contextWindow: live.context_window || 128000,
      maxOutputTokens: live.max_output_tokens || 16384,
      supportsVision: Boolean(live.supports_vision),
      supportsTools: Boolean(live.supports_tools ?? true),
      keyless: false,
      quirks: [],
      executionStatus: live.execution_status || 'ready',
      inLiveGateway: true,
    });
  }

  // Compute provider summaries
  const countByPlatform = new Map();
  const readyByPlatform = new Map();
  for (const m of models) {
    countByPlatform.set(m.platform, (countByPlatform.get(m.platform) || 0) + 1);
    if (m.executionStatus === 'ready') {
      readyByPlatform.set(m.platform, (readyByPlatform.get(m.platform) || 0) + 1);
    }
  }

  const platforms = Array.from(platformNameById.entries())
    .map(([id, name]) => ({
      id,
      name,
      modelCount: countByPlatform.get(id) || 0,
      readyCount: readyByPlatform.get(id) || 0,
    }))
    .filter((p) => p.modelCount > 0)
    .sort((a, b) => b.readyCount - a.readyCount || b.modelCount - a.modelCount || a.name.localeCompare(b.name));

  return {
    platforms,
    models,
    routerEntries,
    searchEngines: catalog.searchEngines || [],
    catalogVersion: catalog.version,
    counts: {
      platforms: platforms.length,
      models: models.length,
      readyModels: models.filter((m) => m.executionStatus === 'ready').length,
      keylessModels: models.filter((m) => m.keyless).length,
    },
  };
}
