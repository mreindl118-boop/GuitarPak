// ACTIVE CHORDS (js/chordtrack.js + js/chordfollow.js inside js/nowplaying.js, shown by
// js/activechords.js): a fake Spotify Link 1.4 (page.route on http://localhost:4590) plays a
// sine-chord song in G minor (Gm Eb Bb F D, one chord a bar), three times faster than real time,
// and answers /api/audio like helper/listen.cs. Checks: the switch (off by default); the chord
// heard shows in the chip, the Keys dots, the Neck rings and the keybed layer; it is remembered
// and shows on time on a replay, with the next chord ahead; off clears everything; an older
// Spotify Link is named and never asked.
const { chromium } = require('playwright');
const env = require('./env');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }
const WIN_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const BASE = 'http://localhost:4590';

// ---- the song: 11025 Hz, 100 BPM, one chord a bar: Gm Eb Bb F D (V of G minor), over and over
const RATE = 11025, BAR = 240 / 100, SPEED = 3, BARS = 16;
const PROG = [[7, 'min'], [3, 'maj'], [10, 'maj'], [5, 'maj'], [2, 'maj']];
const NAMES = { '7:min': 'Gm', '3:maj': 'E♭', '10:maj': 'B♭', '5:maj': 'F', '2:maj': 'D' };
const SCALE = [7, 9, 10, 0, 2, 3, 5];
function chordAt(sec) { const c = PROG[Math.floor(sec / BAR) % PROG.length]; return c[0] + ':' + c[1]; }
function makeSong() {
  const n = Math.round(BAR * RATE), y = new Float32Array(n * BARS), beat = Math.round(n / 4);
  for (let b = 0; b < BARS; b++) {
    const [root, q] = PROG[b % PROG.length], ch = [0, q === 'min' ? 3 : 4, 7].map(i => 55 + ((root + i - 7 + 12) % 12) + (root + i >= 12 + 7 ? 0 : 0));
    const off = b * n;
    for (const m of ch) { const f = 440 * Math.pow(2, (m - 69) / 12); for (let i = 0; i < n; i++) { const e = Math.min(1, i / 300, (n - i) / 300); y[off + i] += e * 0.07 * (Math.sin(2 * Math.PI * f * i / RATE) + 0.3 * Math.sin(4 * Math.PI * f * i / RATE)); } }
    const fb = 440 * Math.pow(2, (36 + root - 69) / 12);
    for (let i = 0; i < n; i++) y[off + i] += 0.1 * Math.sin(2 * Math.PI * fb * i / RATE) * Math.exp(-((i % beat) / RATE) * 3);
    for (let k = 0; k < 4; k++) { const f = 440 * Math.pow(2, (SCALE[(b * 3 + k * 2) % 7] + 72 - 69) / 12); for (let i = k * beat; i < (k + 1) * beat; i++) y[off + i] += 0.04 * Math.sin(2 * Math.PI * f * i / RATE) * Math.exp(-(i - k * beat) / RATE * 4); }
  }
  return y;
}
const AUDIO = makeSong();

function makeHelper(opts) {
  opts = opts || {};
  const h = { status: 'Paused', startPos: 0, startWall: Date.now(), ring: [], heard: 0, lastNow: null, audioAsks: 0 };
  h.pos = t => Math.max(0, Math.min(AUDIO.length / RATE * 1000, h.startPos + (h.status === 'Playing' ? (t - h.startWall) * SPEED : 0)));
  h.play = () => { h.startPos = h.pos(Date.now()); h.startWall = Date.now(); h.status = 'Playing'; };
  h.pause = () => { h.startPos = h.pos(Date.now()); h.startWall = Date.now(); h.status = 'Paused'; };
  h.seek = sec => { h.startPos = sec * 1000; h.startWall = Date.now(); h.heard = h.startPos; };
  h.songSec = () => h.pos(Date.now()) / 1000;
  h.handler = async (route) => {
    const req = route.request(), url = new URL(req.url()), method = req.method();
    const cors = { 'Access-Control-Allow-Origin': req.headers().origin || '*', 'Access-Control-Allow-Headers': 'X-KL, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Private-Network': 'true' };
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const json = (o, status) => route.fulfill({ status: status || 200, headers: Object.assign({ 'Content-Type': 'application/json' }, cors), body: JSON.stringify(o) });
    const t = Date.now();
    if (url.pathname === '/api/ping') return json(opts.old ? { ok: true, app: 'keylights', v: '1.3.0', link: true } : { ok: true, app: 'keylights', v: '1.4.0', link: true, listen: true });
    if (url.pathname === '/api/now') {
      const p = h.pos(t); h.lastNow = { posMs: Math.round(p), posAt: t };
      return json({ ok: true, title: 'Chord Song', artist: 'Band C', album: 'Tests', status: h.status, spotify: true, spotifyOpen: true, app: 'Spotify.exe',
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
      // the PC time of the last sample, on the page's 1x clock: (song position - last /api/now position) / SPEED after it
      const at = h.lastNow ? h.lastNow.posAt + (p - h.lastNow.posMs) / SPEED : t;
      return json({ ok: true, on: true, rate: RATE, from, to, seq: written, t: at, now: t, ago: 20, gap: false, device: 'Speakers (test)', format: '48000 Hz', error: '', b64: Buffer.from(v.buffer).toString('base64') });
    }
    if (url.pathname === '/api/fetch') return json({}, 404);
    return json({ ok: true });
  };
  return h;
}

async function open(browser, helper) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, userAgent: WIN_UA });
  await ctx.addInitScript(() => {
    window.SL_NP_CONFIG = { poll: 150, settle: 60, ask: 500, rbSpacing: 0 };
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('guitarlab.help.seen', 'true'); localStorage.setItem('guitarlab.help.done', 'true'); localStorage.setItem('guitarlab.qz.landed', 'true');
  });
  await ctx.route(BASE + '/**', helper.handler);
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errs.push('console: ' + m.text()); });
  await page.goto(env.URL);
  await page.waitForFunction(() => window.App && App.active && window.SLNowPlaying && window.KLChordFollow && window.SLActiveChords);
  return { ctx, page, errs };
}
const until = async (page, fn, arg, ms) => { try { await page.waitForFunction(fn, arg, { timeout: ms || 8000 }); return true; } catch (e) { return false; } };
const shown = page => page.evaluate(() => ({ a: SLActiveChords.state(), chip: (document.getElementById('ac-chip') || {}).textContent || '', live: document.documentElement.classList.contains('chord-live'),
  cc: (document.getElementById('np-cc') || {}).textContent || '', pcs: App.midi && App.midi.chordPcs }));

(async () => {
  const b = await chromium.launch({ executablePath: env.CHROMIUM });
  const h = makeHelper();
  let { ctx, page, errs } = await open(b, h);
  await page.evaluate(() => SLNowPlaying.setOn(true));
  ok(await until(page, () => { const s = SLNowPlaying.state(); return s.song && s.song.title === 'Chord Song' && !s.song.loading && s.listen === true; }, null, 15000), 'song shown, Spotify Link 1.4 can listen');
  await page.evaluate(() => SLNowPlaying.chooseKey({ pc: 7, mode: 'minor' }));
  ok(await page.evaluate(() => document.getElementById('np-chords') && document.getElementById('np-chords').getAttribute('aria-checked') === 'false'), 'Active chords: a switch in the Follow Spotify section, off by default');
  h.play(); await page.waitForTimeout(800);
  ok(!(await shown(page)).live, 'off: no chord shown while the song plays');

  await page.evaluate(() => SLNowPlaying.setChords(true));
  ok(await until(page, () => document.documentElement.classList.contains('chord-live'), null, 8000), 'on: a chord shows');
  // sample what is shown against the song for a while (first play: heard live)
  let right = 0, total = 0, lags = [];
  for (let i = 0; i < 30; i++) {
    await page.waitForTimeout(250);
    const s = await shown(page), sec = h.songSec();
    if (sec % BAR < 0.9 * SPEED * 0 + 0.9) continue;           // skip the first 0.9 s of each bar (live hearing needs a moment)
    total++; if (s.a.now && (s.a.now.root + ':' + s.a.now.q) === chordAt(sec)) right++;
  }
  ok(total > 10 && right / total >= 0.8, 'first play: the chord shown is the chord playing ' + right + '/' + total);
  const s1 = await shown(page);
  ok(s1.chip.indexOf(s1.a.name) === 0 && Object.values(NAMES).indexOf(s1.a.name) !== -1, 'the chip beside the key shows it, spelled for G minor: ' + JSON.stringify(s1.chip));
  ok(Array.isArray(s1.pcs) && s1.pcs.length === 3 && s1.pcs.join() === s1.a.pcs.slice().sort((x, y) => x - y).join(), 'the keybed chord layer has its notes: ' + JSON.stringify(s1.pcs));
  ok(/^Now .*\(heard\)$/.test(s1.cc), 'the row names it, heard on this first play: ' + s1.cc);
  // the Keys page: chord dots bright, the rest of the key dim
  await page.evaluate(() => App.switchTo('piano')); await page.waitForTimeout(300);
  // a chord change starts a .12 s fade: finish any running fade first, so the read is the
  // brightness the CSS asks for, not a frame in the middle of a fade (the song changes chord
  // every 0.8 s here, so a read could land inside one: the live deploy of 2.4.2 failed on that)
  const dots = await page.evaluate(() => {
    document.getAnimations().forEach(a => { try { a.finish(); } catch (e) {} });
    const on = SLActiveChords.state().pcs, r = { on: [], off: [] };
    document.querySelectorAll('#pn-svg .pn-sdot').forEach(d => { const o = +getComputedStyle(d).opacity; (on.indexOf(+d.getAttribute('data-pc')) !== -1 ? r.on : r.off).push(o); });
    return r;
  });
  ok(dots.on.length > 0 && dots.on.every(o => o > 0.9) && dots.off.length > 0 && dots.off.every(o => o < 0.5), 'Keys: chord dots bright, key dots dim ' + JSON.stringify({ on: dots.on.length, off: dots.off.length }));
  await page.evaluate(() => App.switchTo('fretboard')); await page.waitForTimeout(300);
  const neck = await page.evaluate(() => {
    document.getAnimations().forEach(a => { try { a.finish(); } catch (e) {} });
    const on = SLActiveChords.state().pcs; let a = 0, bad = 0;
    document.querySelectorAll('#fb-svg .fb-jam-ring').forEach(r => { const o = +getComputedStyle(r).opacity, inn = on.indexOf(+r.getAttribute('data-pc')) !== -1; if (inn && o > 0.5) a++; if (!inn && o > 0.5) bad++; });
    const notes = [...document.querySelectorAll('#fb-svg circle.fb-note')].filter(c => on.indexOf(+c.getAttribute('data-pc')) === -1).map(c => +getComputedStyle(c).opacity);
    return { a, bad, dim: notes.length && notes.every(o => o < 0.5) };
  });
  ok(neck.a > 6 && neck.bad === 0 && neck.dim, 'Neck: rings on the chord notes, the key dims ' + JSON.stringify(neck));
  const memo = await page.evaluate(() => { const m = App.store.get('np.chordmap') || {}, k = Object.keys(m)[0]; return k ? m[k].l : null; });
  ok(memo && memo.length >= 4, 'saved for the song while it plays (' + (memo ? memo.length : 0) + ' chord changes)');

  // replay from the start: remembered chords on time, the next one ahead
  h.seek(0);
  await page.waitForTimeout(300);
  let onTime = 0, checked = 0, sawNext = false, sawRemembered = false;
  for (let i = 0; i < 30; i++) {
    await page.waitForTimeout(200);
    const s = await shown(page), sec = h.songSec();
    if (sec > 30) break;
    const ph = sec % BAR;
    if (ph < 0.35 || ph > BAR - 0.25) continue;            // right at a bar line the page and the fake clock differ by a poll
    checked++; if (s.a.now && (s.a.now.root + ':' + s.a.now.q) === chordAt(sec)) onTime++;
    if (s.a.why === 'remembered') sawRemembered = true;
    if (s.a.nextName && s.chip.indexOf('→ ' + s.a.nextName) !== -1) sawNext = true;
  }
  ok(checked > 10 && onTime / checked >= 0.85, 'replay: right chord early in each bar (on time) ' + onTime + '/' + checked);
  ok(sawRemembered, 'replay: shown from memory');
  ok(sawNext, 'replay: the chip shows the next chord ahead');

  // off: everything clears, nothing asked
  await page.evaluate(() => SLNowPlaying.setChords(false));
  const off = await shown(page);
  ok(!off.live && !off.a.now && off.pcs.length === 0, 'off: chip, screen classes and keybed layer clear ' + JSON.stringify(off.pcs));
  ok(await page.evaluate(() => App.store.get('np.chords') === false), 'remembered as off');
  ok(errs.length === 0, 'no page errors: ' + errs.join(' | '));
  await ctx.close();

  // an older Spotify Link (1.3): named, never asked
  const h2 = makeHelper({ old: true });
  ({ ctx, page, errs } = await open(b, h2));
  await page.evaluate(() => { SLNowPlaying.setOn(true); SLNowPlaying.setKeys(false); SLNowPlaying.setChords(true); });
  ok(await until(page, () => { const s = SLNowPlaying.state(); return s.song && !s.song.loading && s.listen === false; }, null, 15000), 'old Spotify Link: listen false');
  h2.play(); await page.waitForTimeout(1000);
  ok((await shown(page)).cc === 'Needs the newer Spotify Link on the PC', 'the row names the update');
  ok(h2.audioAsks === 0, 'never asked for sound');
  ok(errs.length === 0, 'no page errors: ' + errs.join(' | '));
  await ctx.close();
  await b.close();
  console.log(fails ? fails + ' FAILED' : 'all passed');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error('FAIL crashed', e); process.exit(1); });
