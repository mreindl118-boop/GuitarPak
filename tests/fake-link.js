// A fake Spotify Link 1.4 for the browser suites (page.route on http://localhost:4590): it
// "plays" a sine-chord song three times faster than real time and answers /api/ping, /api/now
// and /api/audio like helper/listen.cs. Used by activechords and songtutor.
const env = require('./env');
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
module.exports = { RATE, BAR, SPEED, BARS, PROG, SCALE, chordAt, AUDIO, makeHelper, open, BASE, WIN_UA };
