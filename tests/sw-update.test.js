// UPDATES NEVER INTERRUPT PRACTICE (2.4.2): a new release used to take over an
// open soundLAB by itself - sw.js skipWaiting + clients.claim fired
// controllerchange and app.js reloaded the page at once, mid-lesson (sound
// stops, the LUMI goes dark: it looks like a crash). Now a new version WAITS:
// the open app shows "update ready" and only restarts when the player taps
// Restart now (or on the next launch). This suite serves the repo itself and
// changes sw.js's bytes between loads, the way a real release does.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const env = require('./env');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }
const wait = ms => new Promise(r => setTimeout(r, ms));
// waitForFunction does not await a returned promise, so poll the registration here
async function regUntil(p, fnSrc, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await p.evaluate(src => navigator.serviceWorker.getRegistration().then(g => !!(g && (0, eval)(src)(g))), fnSrc).catch(() => false)) return true;
    await wait(250);
  }
  return false;
}
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.mp3': 'audio/mpeg', '.webmanifest': 'application/manifest+json' };
let release = 0;
const srv = http.createServer((req, res) => {
  let u = decodeURIComponent(req.url.split('?')[0]); if (u.endsWith('/')) u += 'index.html';
  const f = path.join(env.ROOT, u);
  if (!f.startsWith(env.ROOT)) { res.writeHead(403); return res.end(); }
  fs.readFile(f, (e, data) => {
    if (e) { res.writeHead(404); return res.end(); }
    if (u === '/sw.js') data = Buffer.concat([data, Buffer.from('\n// release ' + release + '\n')]);
    res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(data);
  });
});
(async () => {
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const URL = 'http://127.0.0.1:' + srv.address().port + '/index.html';
  const b = await chromium.launch({ executablePath: env.CHROMIUM });
  const ctx = await b.newContext();
  await ctx.addInitScript(() => { ['help.seen', 'help.done', 'qz.landed'].forEach(k => localStorage.setItem('guitarlab.' + k, 'true')); });
  await ctx.route('https://raw.githubusercontent.com/**', r => r.fulfill({ status: 404, body: '' }));
  const p = await ctx.newPage(), errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(URL);
  await p.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 60000 });
  await p.reload();
  await p.waitForFunction(() => window.App && App.active && navigator.serviceWorker.controller, null, { timeout: 30000 });

  // Matt 2026-12-14: "update now, then it flickers, the app asking for the same version".
  // version.json on GitHub said 2.4.2 the moment it was merged, but the live site's deploy
  // had stopped, so Update now reloaded the same files and the bar came straight back.
  console.log('# the feed says a newer version, but the site does not have it yet');
  const V = /APP_VERSION = '([^']+)'/.exec(fs.readFileSync(path.join(env.ROOT, 'js/app.js'), 'utf8'))[1];
  const NEWER = V.split('.').map((n, i) => i === 2 ? +n + 1 : +n).join('.');
  await ctx.unroute('https://raw.githubusercontent.com/**');
  await ctx.route('https://raw.githubusercontent.com/**', r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ version: '0.75.0', web: NEWER }) }));
  await p.evaluate(() => App.checkForUpdate(true));
  await wait(2500);
  let r = await p.evaluate(() => navigator.serviceWorker.getRegistration().then(g => ({ banner: (document.getElementById('app-update') || {}).textContent || '', waiting: !!g.waiting })));
  ok(!r.banner && !r.waiting, 'no Update now while the site still has the same files (tapping it only reloaded the same version, in a loop): ' + JSON.stringify(r));

  console.log('# a new release arrives while soundLAB is open and in use');
  await p.evaluate(() => { window.__alive = 1; App.switchTo('piano'); });
  release = 1;
  await p.evaluate(() => App.checkForUpdate(true)); // the feed check now fetches it
  ok(await regUntil(p, 'g => g.waiting && !g.installing', 60000), 'the feed check downloads the new version by itself');
  await wait(1500);
  r = await p.evaluate(() => ({ alive: window.__alive === 1, page: window.App && App.active, banner: (document.getElementById('app-update') || {}).textContent || '' })).catch(e => ({ err: String(e) }));
  ok(r.alive, 'the open app is NOT reloaded by itself (still on the Keys page, nothing lost): ' + JSON.stringify(r));
  ok(/update|ready/i.test(r.banner || ''), 'a banner says an update is ready: ' + JSON.stringify(r.banner));
  r = await p.evaluate(() => navigator.serviceWorker.getRegistration().then(g => ({ waiting: !!g.waiting })));
  ok(r.waiting, 'the new version waits until asked');

  console.log('# Restart now = the new version, one reload');
  const nav = p.waitForEvent('framenavigated', { timeout: 20000 }).catch(() => null);
  await p.evaluate(() => { const bt = document.querySelector('#app-update .primary'); bt && bt.click(); });
  await nav;
  await p.waitForFunction(() => window.App && App.active, null, { timeout: 30000 });
  await wait(800);
  r = await p.evaluate(() => navigator.serviceWorker.getRegistration().then(g => ({ waiting: !!g.waiting, alive: window.__alive === 1, banner: !!document.getElementById('app-update') })));
  ok(!r.alive && !r.waiting, 'Restart now reloads onto the new version (none left waiting): ' + JSON.stringify(r));
  ok(!r.banner, 'no update banner after the restart');

  console.log('# a release the browser finds by itself while the app is open');
  await p.evaluate(() => { window.__alive = 1; });
  release = 2;
  await p.evaluate(() => navigator.serviceWorker.getRegistration().then(r => r.update()));
  await regUntil(p, 'g => g.waiting && !g.installing', 60000);
  await wait(1500);
  r = await p.evaluate(() => ({ alive: window.__alive === 1 }));
  ok(r.alive, 'still not reloaded by itself');

  console.log('# the one-time move from a worker before 2.4.2 (no marker cache)');
  await p.evaluate(() => caches.keys().then(ks => Promise.all(ks.filter(k => /-waits$/.test(k)).map(k => caches.delete(k)))));
  release = 3;
  await p.evaluate(() => navigator.serviceWorker.getRegistration().then(r => r.update()));
  await regUntil(p, "g => !g.installing && !g.waiting && g.active && g.active.state === 'activated'", 60000);
  r = await p.evaluate(() => navigator.serviceWorker.getRegistration().then(g => caches.keys().then(ks => ({ waiting: !!g.waiting, marker: ks.some(k => /-waits$/.test(k)), banner: !!document.getElementById('app-update') }))));
  ok(!r.waiting && r.marker, 'without the marker the new worker takes over at once (old apps cannot ask) and sets the marker: ' + JSON.stringify(r));

  ok(errs.length === 0, 'no page errors: ' + JSON.stringify(errs.slice(0, 3)));
  await b.close(); srv.close();
  console.log(fails ? 'FAILED ' + fails : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
