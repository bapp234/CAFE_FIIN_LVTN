// Uses installed Edge + Node only. CMS responses are isolated TEST FIXTURES,
// never production data. --real-api runs read-only checks against localhost:5107.
// Run after npm run build; no real CMS override is modified.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const build = process.argv.find((arg) => arg.startsWith('--build='))?.slice('--build='.length) ?? 'combined';
assert.ok(['combined', 'storefront'].includes(build), 'Choose --build=combined or --build=storefront');
const root = resolve(dirname(fileURLToPath(import.meta.url)),
  `../dist/${build === 'storefront' ? 'storefront' : 'coffee-shop-web'}/browser`);
const profile = await mkdtemp(resolve(tmpdir(), 'fiin-cms-header-'));
const edgePath = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const realApi = process.argv.includes('--real-api');
const legacyRevision = 'fcb4867179aa2d3ee5ed94f8b2ea3dd256683154';
const snapshotPath = process.argv.find((arg) => arg.startsWith('--snapshot='))?.slice('--snapshot='.length);
assert.ok(!(realApi && snapshotPath), 'Snapshot replay must remain isolated from the real API');
const snapshot = snapshotPath ? JSON.parse(await readFile(snapshotPath, 'utf8')) : null;
if (snapshot) assert.deepEqual(snapshot.duplicateKeys, [], 'Review duplicate properties before replay');
const overrides = snapshot ? structuredClone(snapshot.pages.GLOBAL.overrides)
  : { 'GLOBAL_HEADER::a:1': { text: 'Trang chủ đã chỉnh', href: '#about-title' } };
const pageOverrides = Object.fromEntries(Object.entries(snapshot?.pages ?? {})
  .filter(([group]) => group !== 'GLOBAL').map(([group, page]) => [group, structuredClone(page.overrides)]));
const originalGlobal = structuredClone(overrides);
const originalPages = JSON.stringify(pageOverrides);
const originalLegacy = JSON.stringify({ 'GLOBAL_HEADER::a:1': overrides['GLOBAL_HEADER::a:1'] });
const legacyHome = overrides['GLOBAL_HEADER::a:1'];
const expectedLegacyText = typeof legacyHome === 'string' ? legacyHome : legacyHome?.text;
let legacySource;
if (snapshot) {
  // Replay the actual pre-fix DOM functions from an immutable revision, without checkout,
  // rebuilding an old app, or writing any source/production data.
  const ts = (await import('typescript')).default;
  const original = execFileSync('git', ['show', `${legacyRevision}:frontend/src/app/core/cms_inline_editor.ts`],
    { cwd: resolve(root, '../../../..'), encoding: 'utf8' });
  const parsed = ts.createSourceFile('legacy.ts', original, ts.ScriptTarget.Latest, true);
  const names = new Set(['isEditorUi', 'hasDirectTextContent', 'isInteractiveContainer',
    'getNonDecorativeElementChildren', 'findTextEditHost', 'readSafeElementText', 'writeSafeElementText',
    'findElementByKey', 'normalizeOverrideEntry', 'sanitizeCmsHref', 'applySingleEntryToElement', 'applyOverridesToDom']);
  const selected = parsed.statements.filter((node) =>
    (ts.isFunctionDeclaration(node) && names.has(node.name?.text)) ||
    (ts.isVariableStatement(node) && node.declarationList.declarations.some((decl) => decl.name.getText(parsed) === 'EDITOR_UI_SELECTOR')));
  assert.equal(selected.length, names.size + 1, 'All legacy DOM functions must come from the pre-fix revision');
  legacySource = ts.transpileModule(selected.map((node) => node.getText(parsed)).join('\n'),
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText
    .replace(/^export (?=function )/gm, '');
}
const exceptions = [];
let intercepted = 0;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg' };
const server = createServer(async (req, res) => {
  const requested = resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://localhost').pathname));
  if (requested !== root && !requested.startsWith(root + sep)) { res.writeHead(403).end(); return; }
  try {
    const path = extname(requested) ? requested : resolve(root, 'index.html');
    const body = await readFile(path);
    res.writeHead(200, { 'Content-Type': types[extname(path)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise((done, fail) => { server.once('error', fail); server.listen(4200, '127.0.0.1', done); });
const edge = spawn(edgePath, ['--headless=new', '--disable-gpu', '--no-first-run',
  '--no-default-browser-check', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'],
{ windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
let ws;
try {
  const browserUrl = await new Promise((done, fail) => {
    const timer = setTimeout(() => fail(new Error('Edge startup timed out')), 20000);
    edge.once('error', fail);
    edge.stderr.on('data', (data) => {
      const match = data.toString().match(/DevTools listening on (ws:\/\/\S+)/);
      if (match) { clearTimeout(timer); done(match[1]); }
    });
  });
  ws = new WebSocket(browserUrl);
  await new Promise((done, fail) => { ws.onopen = done; ws.onerror = fail; });
  let seq = 0;
  const pending = new Map();
  let session;
  function cdp(method, params = {}, sessionId = session) {
    const id = ++seq;
    return new Promise((done, fail) => {
      const timer = setTimeout(() => { pending.delete(id); fail(new Error(`CDP timeout: ${method}`)); }, 20000);
      pending.set(id, { done, fail, timer });
      ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }
  ws.onmessage = async ({ data }) => {
    const message = JSON.parse(data);
    const call = pending.get(message.id);
    if (call) {
      clearTimeout(call.timer); pending.delete(message.id);
      if (message.error) call.fail(new Error(JSON.stringify(message.error)));
      else call.done(message.result);
    }
    if (message.method === 'Runtime.exceptionThrown') exceptions.push(message.params.exceptionDetails);
    if (message.method === 'Fetch.requestPaused') {
      intercepted++;
      const { requestId, request } = message.params;
      const url = new URL(request.url);
      let body = { success: false, message: 'Isolated localhost fixture: API unavailable', data: null };
      if (url.pathname.includes('/cms/public/pages/CMS_OVERRIDES_')) {
        const group = url.pathname.split('CMS_OVERRIDES_')[1];
        body = { success: true, data: { contentJson: JSON.stringify(
          group === 'GLOBAL' ? overrides : pageOverrides[group] ?? {},
        ) } };
      } else if (url.pathname.includes('/cms/public/sections')) {
        body = { success: true, data: [] };
      } else if (url.pathname.includes('/cms/public/pages/')) {
        body = { success: true, data: null };
      }
      try {
        await cdp('Fetch.fulfillRequest', { requestId, responseCode: 200,
          responseHeaders: [ { name: 'Content-Type', value: 'application/json' },
            { name: 'Access-Control-Allow-Origin', value: 'http://127.0.0.1:4200' },
            { name: 'Access-Control-Allow-Credentials', value: 'true' },
            { name: 'Access-Control-Allow-Headers', value: '*' } ],
          body: Buffer.from(JSON.stringify(body)).toString('base64') });
      } catch (error) { exceptions.push({ description: error.message }); }
    }
  };
  const target = await cdp('Target.createTarget', { url: 'about:blank' }, null);
  session = (await cdp('Target.attachToTarget', { targetId: target.targetId, flatten: true }, null)).sessionId;
  await cdp('Page.enable');
  await cdp('Runtime.enable');
  if (!realApi) await cdp('Fetch.enable', { patterns: [{ urlPattern: 'http://localhost:5107/*' }] });
  async function evaluate(expression) {
    const result = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  }
  async function until(expression) {
    const deadline = Date.now() + 30000;
    while (Date.now() < deadline) {
      if (await evaluate(expression)) return;
      await new Promise((done) => setTimeout(done, 200));
    }
    throw new Error(`DOM condition timed out: ${expression}`);
  }
  async function navigate(path) {
    await cdp('Page.navigate', { url: `http://127.0.0.1:4200${path}` });
    await until('!!document.querySelector("app-root header[data-cms-region]")');
    await new Promise((done) => setTimeout(done, 1000));
  }
  async function screenshot(name) {
    const shot = await cdp('Page.captureScreenshot', { format: 'png' });
    const path = resolve(profile, name);
    await writeFile(path, Buffer.from(shot.data, 'base64'));
    console.log(`Screenshot: ${path}`);
  }
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await navigate('/');
  if (!realApi) {
    await until(`document.querySelector("[data-cms-key='nav.home']")?.textContent === ${JSON.stringify(expectedLegacyText)}`);
    console.log('PASS: legacy saved Landing navigation remains visible');
  } else {
    assert.equal(await evaluate(`document.querySelector("[data-cms-key='nav.home']")?.textContent`), 'Trang chủ');
    console.log('PASS: Landing rendered with real localhost API; no mock responses');
  }
  await navigate('/home');
  async function checkPhone(number) {
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll("[data-cms-key='contact.phone']")).map(el => el.textContent)`), [number, number]);
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll("[data-cms-key='contact.call']")).map(el => el.getAttribute("href"))`), [`tel:${number}`, `tel:${number}`]);
  }
  await checkPhone('19001755');
  if (snapshot) {
    const baseline = await evaluate(`(() => { ${legacySource}
      const phone = document.querySelector('.delivery-item .circle-link');
      const matchesHotline = findElementByKey('GLOBAL_HEADER::a:1') === phone;
      applyOverridesToDom(${JSON.stringify(originalGlobal)});
      return { matchesHotline, text: phone.textContent.trim(), href: phone.getAttribute('href') };
    })()`);
    assert.equal(baseline.matchesHotline, true);
    assert.equal(baseline.text, 'Trang chủ');
    assert.equal(baseline.href, 'tel:19001755');
    await screenshot('legacy-production-replay-broken.png');
    console.log('REPRODUCED: unmodified pre-fix DOM functions apply production GLOBAL_HEADER::a:1 to the hotline: Trang chủ; tel link remains original');
    await cdp('Page.reload');
    await until(`!!document.querySelector("[data-cms-key='contact.phone']")`);
    await new Promise((done) => setTimeout(done, 1000));
    await checkPhone('19001755');
    console.log('PASS: current local build restores 19001755 and tel:19001755 using the same production snapshot');
  }
  await screenshot('storefront-desktop.png');
  console.log(realApi ? 'PASS: real API renders both Storefront phone labels and tel links correctly'
    : 'PASS: legacy Landing text/href cannot replace either Storefront phone');
  if (!realApi) overrides['LANDING_HEADER::KEY::nav.home'] = { text: 'Trang chủ riêng', href: '#newsletter-title' };
  await navigate('/');
  if (!realApi) {
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll("[data-cms-key='nav.home']")).map(el => [el.textContent,el.getAttribute("href")])`),
      [['Trang chủ riêng', '#newsletter-title'], ['Trang chủ riêng', '#newsletter-title']]);
    console.log('PASS: explicit Landing desktop/mobile navigation synchronizes');
  }
  await navigate('/home');
  await checkPhone('19001755');
  await cdp('Page.reload');
  await until(`!!document.querySelector("[data-cms-key='contact.phone']")`);
  await new Promise((done) => setTimeout(done, 1000));
  await checkPhone('19001755');
  console.log('PASS: Storefront source phone and tel link survive route change and F5');
  await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  // Test the supported reduced-motion path; the existing animated menu clears
  // clipPath back to its collapsed CSS value (separate from CMS key collisions).
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await evaluate('document.querySelector(".mobile-menu-toggle").click()');
  await new Promise((done) => setTimeout(done, 500));
  await checkPhone('19001755');
  assert.equal(await evaluate('getComputedStyle(document.querySelector(".mobile-nav-panel")).clipPath'), 'none');
  await screenshot('storefront-mobile.png');
  if (!realApi) {
    overrides['STOREFRONT_HEADER::KEY::contact.phone'] = '19001234';
    overrides['STOREFRONT_HEADER::KEY::contact.call'] = { href: 'tel:19001234' };
    await navigate('/home');
    await checkPhone('19001234');
  }
  assert.equal(JSON.stringify({ 'GLOBAL_HEADER::a:1': overrides['GLOBAL_HEADER::a:1'] }), originalLegacy);
  for (const [key, value] of Object.entries(originalGlobal)) {
    if (!['LANDING_HEADER::KEY::nav.home', 'STOREFRONT_HEADER::KEY::contact.phone', 'STOREFRONT_HEADER::KEY::contact.call'].includes(key)) {
      assert.deepEqual(overrides[key], value, `Retain unrelated global entry ${key}`);
    }
  }
  assert.equal(JSON.stringify(pageOverrides), originalPages, 'Retain every original page override');
  assert.equal(exceptions.length, 0, JSON.stringify(exceptions));
  if (realApi) {
    assert.equal(intercepted, 0);
    console.log('PASS: real localhost API + DB read-only smoke check; original phone/tel correct; no mock responses; no uncaught JS exceptions');
  } else {
    assert.ok(intercepted > 0);
    console.log(`PASS: scoped Storefront phone edits work; original legacy fixture retained; ${intercepted} mock API requests; no uncaught JS exceptions`);
  }
} finally {
  if (ws?.readyState === WebSocket.OPEN) ws.close();
  edge.kill();
  server.closeAllConnections();
  await new Promise((done) => server.close(done));
}
