#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const outFile = path.join(rootDir, 'data', 'catalog.json');

const CATALOG_URL = 'https://freellmapi.co/assets/data.js';

async function main() {
  console.log(`Fetching FreeLLMAPI catalog from ${CATALOG_URL}...`);
  const res = await fetch(CATALOG_URL, {
    headers: { 'User-Agent': 'freellmapi-hub/1.0' },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ${res.statusText}`);
  }
  const source = await res.text();
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { timeout: 5000 });

  const snapshot = sandbox.window?.CATALOG_SNAPSHOT;
  if (!snapshot || !Array.isArray(snapshot.models) || !Array.isArray(snapshot.platforms)) {
    throw new Error('Unexpected catalog payload shape from freellmapi.co');
  }

  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify(snapshot, null, 2) + '\n', 'utf8');
  console.log(
    `Saved ${snapshot.platforms.length} providers and ${snapshot.models.length} models (version ${snapshot.version}) to data/catalog.json`,
  );
}

main().catch((err) => {
  console.error('Failed to sync catalog:', err.message);
  process.exit(1);
});
