// KEY CHANGES TOO (js/keyfollow.js + js/keytrack.js inside js/nowplaying.js): a fake
// Spotify Link 1.4 (page.route on http://localhost:4590) plays a sine-chord song that
// moves from C major to D major at about 0:44, six times faster than real time, and
// answers /api/audio the way helper/listen.cs does (one channel, 16-bit, base64).
// Checks: Off by default (2.6.3), turned on; heard -> app key moves (fb:set source
// spotify) + toast + remembered + the Voice page's flag and count-in (2.6.3);
// replay -> on time; seek back; a key changed by hand stops it until "Follow the song
// again"; the switch; an older Spotify Link (no listening) is named, never asked.
const { chromium } = require('playwright');
const env = require('./env');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }
const WIN_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const BASE = 'http://localhost:4590';

// ---- a sine-chord song at 11025 Hz: I V vi IV in C major (44 s), then the same in D major (44 s) ----
const RATE = 11025, BAR = 240 / 110;
function part(pc, seconds) {
  const MAJ = [0, 2, 4, 5, 7, 9, 11], root = 60 + pc, tri = (r, minor) => [r, r + (minor ? 3 : 4), r + 7];
  return { bars: Math.round(seconds / BAR), chords: [tri(root), tri(root - 5), tri(root - 3, true), tri(root - 7)], scale: MAJ.map(i => (pc + i) % 12) };
}
function song(parts) {
  const out = [];
  for (const p of parts) for (let b = 0; b < p.bars; b++) {
    const ch = p.chords[b % p.chords.length], n = Math.round(BAR * RATE), x = new Float32Array(n), beat = Math.round(n / 4);
    for (const m of ch) { const f = 440 * Math.pow(2, (m - 69) / 12); for (let i = 0; i < n; i++) { const e = Math.min(1, i / 300, (n - i) / 300); x[i] += e * 0.07 * (Math.sin(2 * Math.PI * f * i / RATE) + 0.3 * Math.sin(4 * Math.PI * f * i / RATE)); } }
    const fb = 440 * Math.pow(2, (ch[0] - 12 - 69) / 12);
    for (let i = 0; i < n; i++) x[i] += 0.1 * Math.sin(2 * Math.PI * fb * i / RATE) * Math.exp(-((i % beat) / RATE) * 3);
    for (let k = 0; k < 4; k++) { const f = 440 * Math.pow(2, (p.scale[(b * 3 + k * 2) % 7] + 72 - 69) / 12); for (let i = k * beat; i < (k + 1) * beat && i < n; i++) x[i] += 0.05 * Math.sin(2 * Math.PI * f * i / RATE) * Math.exp(-(i - k * beat) / RATE * 4); }
    out.push(x);
  }
  let len = 0; out.forEach(a => len += a.length); const y = new Float32Array(len); let at = 0; out.forEach(a => { y.set(a, at); at += a.length; }); return y;
}
const A = part(0, 44), AUDIO = song([A, part(2, 44)]), CHANGE_AT = A.bars * Math.round(BAR * RATE) / RATE, SPEED = 6;

// ---- a fake Spotify Link: Windows-style timeline (position + the time of it) and the PC sound ----
function makeHelper(opts) {
  opts = opts || {};
  const h = { status: 'Paused', startPos: 0, startWall: Date.now(), ring: [], heard: 0, lastNow: null, audioAsks: 0, pings: 0 };
  h.pos = t => Math.max(0, Math.min(AUDIO.length / RATE * 1000, h.startPos + (h.status === 'Playing' ? (t - h.startWall) * SPEED : 0)));
  h.play = () => { h.startPos = h.pos(Date.now()); h.startWall = Date.now(); h.status = 'Playing'; };
  h.seek = sec => { h.startPos = sec * 1000; h.startWall = Date.now(); h.heard = h.startPos; };
  h.songSec = () => h.pos(Date.now()) / 1000;
  h.handler = async (route) => {
    const req = route.request(), url = new URL(req.url()), method = req.method();
    const cors = { 'Access-Control-Allow-Origin': req.headers().origin || '*', 'Access-Control-Allow-Headers': 'X-KL, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Private-Network': 'true' };
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const json = (o, status) => route.fulfill({ status: status || 200, headers: Object.assign({ 'Content-Type': 'application/json' }, cors), body: JSON.stringify(o) });
    const t = Date.now();
    if (url.pathname === '/api/ping') { h.pings++; return json(opts.old ? { ok: true, app: 'keylights', v: '1.3.0', link: true } : { ok: true, app: 'keylights', v: '1.4.0', link: true, listen: true }); }
    if (url.pathname === '/api/now') {
      const p = h.pos(t); h.lastNow = { posMs: Math.round(p), posAt: t };
      return json({ ok: true, title: 'Key Song', artist: 'Band K', album: 'Tests', status: h.status, spotify: true, spotifyOpen: true, app: 'Spotify.exe',
        durationSec: Math.ceil(AUDIO.length / RATE), positionSec: Math.round(p / 1000), posMs: Math.round(p), posAt: t, now: t, sessions: 1 });
    }
    if (url.pathname === '/api/audio') {
      if (opts.old) return route.fulfill({ status: 404, headers: cors, body: 'not found' });
      h.audioAsks++;
      const p = h.pos(t);
      if (h.status === 'Playing' && p > h.heard) for (let i = Math.floor(h.heard / 1000 * RATE); i < Math.floor(p / 1000 * RATE); i++) h.ring.push(AUDIO[i] || 0);
      h.heard = p;
      let from = Number(url.searchParams.get('from')); const written = h.ring.length;
      if (!(from >= 0) || from > written) from = written;
      const to = Math.min(written, from + 180000), v = new Int16Array(to - from);
      for (let i = from; i < to; i++) v[i - from] = Math.max(-32768, Math.min(32767, Math.round(h.ring[i] * 32767)));
      const at = h.lastNow ? h.lastNow.posAt + (p - h.lastNow.posMs) : t;     // the page's 1x clock lands on the song position
      return json({ ok: true, on: true, rate: RATE, from, to, seq: written, t: at, now: t, ago: 20, gap: false, device: 'Speakers (test)', format: '48000 Hz', error: '', b64: Buffer.from(v.buffer).toString('base64') });
    }
    if (url.pathname === '/api/fetch') return json({}, 404);                 // no catalogs: the key is picked in the test
    return json({ ok: true });
  };
  return h;
}

async function open(browser, helper, keysOn) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, userAgent: WIN_UA });
  await ctx.addInitScript(keysOn => {
    window.SL_NP_CONFIG = { poll: 150, settle: 60, ask: 500, rbSpacing: 0 };
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    if (keysOn) localStorage.setItem('guitarlab.np.keys', 'true');   // Key changes too was turned on before
    localStorage.setItem('guitarlab.np.modes', 'false');   // the mode finder listens too (2.4.4): off, so the asks counted here are key changes only
    localStorage.setItem('guitarlab.help.seen', 'true'); localStorage.setItem('guitarlab.help.done', 'true'); localStorage.setItem('guitarlab.qz.landed', 'true');
  }, !!keysOn);
  await ctx.route(BASE + '/**', helper.handler);
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errs.push('console: ' + m.text()); });
  await page.goto(env.URL);
  await page.waitForFunction(() => window.App && App.active && window.SLNowPlaying && window.KLKeyFollow);
  return { ctx, page, errs };
}
const st = page => page.evaluate(() => SLNowPlaying.state());
const until = async (page, fn, arg, ms) => { try { await page.waitForFunction(fn, arg, { timeout: ms || 8000 }); return true; } catch (e) { return false; } };
const appKey = page => page.evaluate(() => ({ root: App.store.get('fb.root'), scale: App.store.get('fb.scale'), kc: (document.getElementById('np-kc') || {}).textContent || '', toast: (document.getElementById('app-toast') || {}).textContent || '' }));

(async () => {
  const b = await chromium.launch({ executablePath: env.CHROMIUM });
  const h = makeHelper();
  let { ctx, page, errs } = await open(b, h);
  await page.evaluate(() => SLNowPlaying.setOn(true));
  ok(await until(page, () => { const s = SLNowPlaying.state(); return s.song && s.song.title === 'Key Song' && !s.song.loading && s.listen === true; }, null, 15000), 'song shown, Spotify Link 1.4 can listen');
  await page.evaluate(() => SLNowPlaying.chooseKey({ pc: 0, mode: 'major' }));
  let k = await appKey(page);
  ok(k.root === 0, 'the app key is the song key (C): ' + JSON.stringify(k));
  ok(h.audioAsks === 0, 'nothing listened to while paused');
  // 2.6.3 (the owner, 2026-12-18: "make key changes not a default"): Off until turned on
  ok(await page.evaluate(() => document.getElementById('np-keys').getAttribute('aria-checked') === 'false' && App.store.get('np.keys', null) === null), 'Key changes too: OFF by default');
  await page.click('#ctx-btn'); await page.click('#np-keys'); await page.click('#ctx-btn');
  ok(await page.evaluate(() => document.getElementById('np-keys').getAttribute('aria-checked') === 'true' && App.store.get('np.keys') === true), 'turned on by hand: remembered');
  await page.evaluate(() => App.switchTo('vocal'));   // the Voice page shows the key changes (2.6.3)

  h.play();
  ok(await until(page, () => /Listening/.test(document.getElementById('np-kc').textContent), null, 6000), 'it says it listens: ' + (await appKey(page)).kc);
  ok(await until(page, () => App.store.get('fb.root') === 2, null, 25000), 'the change is heard: the app key moves to D');
  const heardAt = h.songSec(); k = await appKey(page); const s1 = await st(page);
  ok(heardAt > CHANGE_AT && heardAt - CHANGE_AT < 25, 'heard ' + (heardAt - CHANGE_AT).toFixed(1) + ' s after the change at ' + CHANGE_AT.toFixed(1));
  ok(/^Key change at 0:4\d \(heard just now\)$/.test(k.kc), 'the row says when: ' + k.kc);
  ok(k.toast === 'Key change: D major', 'a toast names the new key: ' + k.toast);
  ok(s1.song.key === 'D major' && s1.changes.live && s1.changes.live.why === 'heard', 'the section shows D major: ' + JSON.stringify(s1.changes.live));
  ok(await page.evaluate(() => /^The song starts in C major\./.test(document.getElementById('np-why').textContent)), 'the reason line names the start key');
  const mem = await page.evaluate(() => App.store.get('np.changes'));
  const list = mem && mem[s1.song.id];
  ok(list && list.length === 1 && list[0].shift === 2 && Math.abs(list[0].t - CHANGE_AT) < 4, 'remembered for the song: ' + JSON.stringify(mem));
  let kc = await page.evaluate(() => SLVocal.kc());
  ok(!kc.hidden && /^Key change\s*C major( pent)? → D major( pent)?\s*up a whole step$/.test(kc.text), 'the Voice page flags it: ' + kc.text);

  // play it again from the start: C at once, then D on time; the Voice page counts it in
  h.seek(0);
  ok(await until(page, () => App.store.get('fb.root') === 0, null, 4000), 'back at the start: C again');
  ok(await until(page, () => /^Key change in (0:[0-3]\d|\d)\s*→ D major( pent)?\s*up a whole step$/.test(SLVocal.kc().text), null, 9000), 'the Voice page counts in to the remembered change: ' + (await page.evaluate(() => SLVocal.kc().text)));
  const parts = await page.evaluate(() => App.nowPlaying.keyParts());
  ok(parts && parts.parts.length === 2 && parts.parts[0].root === 0 && parts.parts[1].root === 2 && /^major/.test(parts.parts[1].scale) && parts.parts[1].scale === parts.parts[0].scale && parts.playing, 'keyParts: C from 0:00, D from ' + (parts && parts.parts[1] ? parts.parts[1].t.toFixed(1) : '?'));
  ok(await until(page, () => App.store.get('fb.root') === 2, null, 15000), 'the remembered change moves the key');
  const late = h.songSec() - list[0].t;
  ok(late >= -0.2 && late < 2.5, 'on time: ' + late.toFixed(2) + ' s');
  k = await appKey(page);
  ok(/\(remembered\)$/.test(k.kc), 'the row says remembered: ' + k.kc);

  // a key changed by hand: the song's keys wait (no listening) until "Follow the song again"
  await page.evaluate(() => { App.store.set('fb.root', 7); App.emit('fb:set', { source: 'user', root: 7 }); });
  await page.waitForTimeout(400);
  const asks = h.audioAsks; await page.waitForTimeout(900);
  k = await appKey(page);
  ok(k.root === 7 && /changed the key by hand/.test(k.kc), 'a hand change wins and the row says so: ' + JSON.stringify(k));
  ok(h.audioAsks === asks, 'no listening while the hand pick holds (' + (h.audioAsks - asks) + ' asks)');
  await page.click('#ctx-btn'); await page.waitForTimeout(100);
  const again = page.locator('[data-npagain]');
  ok(await again.count() === 1, 'a Follow the song again chip');
  await again.click();
  ok(await until(page, () => App.store.get('fb.root') === 2, null, 4000), 'following again: the key of this part (D)');
  await page.waitForTimeout(600);
  ok(h.audioAsks > asks, 'listening again');

  // the switch: off = the song's start key, nothing asked
  await page.click('#np-keys');
  ok(await until(page, () => App.store.get('fb.root') === 0, null, 3000), 'Key changes too off: back to the song key (C)');
  const asks2 = h.audioAsks; await page.waitForTimeout(800);
  ok(h.audioAsks === asks2, 'off: no listening');
  ok(await page.evaluate(() => App.store.get('np.keys') === false), 'remembered as off');
  await page.click('#np-keys');
  ok(await until(page, () => App.store.get('fb.root') === 2, null, 4000), 'on again: D (the part playing now)');
  ok(errs.length === 0, 'no page errors: ' + errs.join(' | '));
  await ctx.close();

  // an older Spotify Link (1.3, cannot listen): named in the row, /api/audio never asked
  const h2 = makeHelper({ old: true });
  ({ ctx, page, errs } = await open(b, h2, true));
  await page.evaluate(() => SLNowPlaying.setOn(true));
  ok(await until(page, () => { const s = SLNowPlaying.state(); return s.song && !s.song.loading && s.listen === false; }, null, 15000), 'old Spotify Link: listen false');
  await page.evaluate(() => SLNowPlaying.chooseKey({ pc: 0, mode: 'major' }));
  h2.play(); await page.waitForTimeout(1200);
  k = await appKey(page);
  ok(k.kc === 'Needs the newer Spotify Link on the PC', 'the row names the update: ' + k.kc);
  ok(h2.audioAsks === 0, 'never asked for sound');
  ok(errs.length === 0, 'no page errors: ' + errs.join(' | '));
  await ctx.close();

  await b.close();
  console.log(fails ? fails + ' FAILED' : 'all passed');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error('FAIL crashed', e); process.exit(1); });
