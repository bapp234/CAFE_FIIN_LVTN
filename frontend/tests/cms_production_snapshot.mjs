// GET only: capture published CMS overrides for an isolated localhost replay.
// Keep response bodies in the OS temp directory, outside the repository.
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';

const storefront = 'https://fiincoffee-storefront.pages.dev';
const origin = 'https://fiin-gnfahebwetave4bg.eastasia-01.azurewebsites.net';
const groups = ['GLOBAL', 'LANDING', 'HOME', 'SAN_PHAM', 'TIN_TUC', 'UU_DAI', 'CHINH_SACH_DOI_TRA', 'LANDING_CMS'];

// JSON.parse discards duplicate properties. Inspect top-level names in the raw
// override JSON as well, while ignoring strings nested inside entry objects.
function topLevelKeys(json) {
  JSON.parse(json);
  const keys = [];
  let depth = 0;
  for (let i = 0; i < json.length; i++) {
    const char = json[i];
    if (char === '"') {
      const start = i++;
      while (i < json.length) {
        if (json[i] === '\\') i += 2;
        else if (json[i] === '"') break;
        else i++;
      }
      let next = i + 1;
      while (/\s/.test(json[next] || '') && next < json.length) next++;
      if (depth === 1 && json[next] === ':') keys.push(JSON.parse(json.slice(start, i + 1)));
    } else if (char === '{' || char === '[') depth++;
    else if (char === '}' || char === ']') depth--;
  }
  return keys;
}

async function get(url) {
  const response = await fetch(url, { method: 'GET', redirect: 'error', signal: AbortSignal.timeout(25000) });
  assert.equal(response.status, 200, `${url}: HTTP ${response.status}`);
  return { url, status: response.status, date: response.headers.get('date'), body: await response.text() };
}

const config = await get(`${storefront}/app-config.js`);
assert.ok(config.body.includes(origin), 'Published Storefront must point at the audited Azure API');
const pages = {};
const duplicateKeys = [];
const crossScopeCollisions = [];
const relevant = [];
let entries = 0;
for (const group of groups) {
  const response = await get(`${origin}/api/v1/cms/public/pages/CMS_OVERRIDES_${group}`);
  const api = JSON.parse(response.body);
  assert.equal(api.success, true, group);
  const content = api.data?.contentJson ?? '{}';
  const map = JSON.parse(content);
  assert.ok(map && typeof map === 'object' && !Array.isArray(map), group);
  const keys = topLevelKeys(content);
  const seen = new Set();
  for (const key of keys) {
    if (seen.has(key)) duplicateKeys.push({ group, key });
    seen.add(key);
  }
  entries += keys.length;
  for (const [key, value] of Object.entries(map)) {
    if (/HEADER|Trang chủ|19001755|tel:/i.test(key + JSON.stringify(value))) relevant.push({ group, key, value });
    if (group !== 'GLOBAL' && Object.hasOwn(pages.GLOBAL?.overrides ?? {}, key)) {
      crossScopeCollisions.push({ group, key });
    }
  }
  pages[group] = { ...response, data: api.data, overrides: map };
}
const directory = await mkdtemp(resolve(tmpdir(), 'fiin-cms-production-readonly-'));
const path = resolve(directory, 'published-overrides.json');
const snapshot = { capturedAt: new Date().toISOString(), method: 'GET', origin, config,
  pages, duplicateKeys, crossScopeCollisions };
await writeFile(path, JSON.stringify(snapshot, null, 2));
const comparePath = process.argv.find((arg) => arg.startsWith('--compare='))?.slice('--compare='.length);
if (comparePath) {
  const before = JSON.parse(await readFile(comparePath, 'utf8'));
  assert.equal(before.origin, origin);
  for (const group of groups) assert.deepEqual(pages[group].data, before.pages[group].data,
    `Published ${group} content/metadata changed since the initial read`);
}
console.log(JSON.stringify({ snapshot: path, pageCount: groups.length, entryCount: entries,
  ...(comparePath ? { publishedContentAndMetadataUnchanged: true } : {}),
  duplicateKeys, crossScopeCollisions, relevant }, null, 2));
