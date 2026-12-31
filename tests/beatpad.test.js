// soundLAB Gear > Beat Pad (js/beatpad.js, js/beatpad-engine.js, js/beatpad-dsp.js,
// css/beatpad.css; docs/BEAT-PAD.md): the Steam Controller as a beat pad.
//
// How this suite drives it, with no controller and no helper program:
//   - js/controllerlink.js is served as a small STAND-IN (App.controllerLink that
//     only writes down what the tab asks for), so the suite does not depend on the
//     real link. The controller's buttons arrive as the bus events of the shared
//     contract: App.emit('ctl:pad' | 'ctl:btn' | 'ctl:press' | 'ctl:stick' |
//     'ctl:touchpad'). One block at the end loads the REAL module and feeds it
//     helper frames through its own test hook (SLControllerLink.simulate).
//   - Sounds are WAV files made here (a loop at a known tempo, a hit with silence
//     in front); what was sounded is read from the engine's own list
//     (SLBeatEngine.log) and its voices.
//   - MIDI is a fake Web MIDI with a LUMI (in + out) and a synth (out); every
//     byte a port is sent is kept.
// Nothing here looks at the time of day: every time is the audio clock's.
const { chromium } = require('playwright');
const env = require('./env');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }
const J = JSON.stringify;
const near = (a, b, tol) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= tol;

// ---- WAV files made here ----------------------------------------------------
function wavBytes(d, sr) {
  const n = d.length, buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(sr, 24);
  buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(d[i] * 32767))), 44 + i * 2);
  return buf;
}
// a loop: a 440 Hz pluck on every beat (so its pitch and its beats can both be measured)
function toneLoop(bpm, bars, sr) {
  const beat = 60 / bpm, n = Math.round(bars * 4 * beat * sr), d = new Float32Array(n);
  for (let b = 0; b < bars * 4; b++) {
    const i0 = Math.round(b * beat * sr), len = Math.round(beat * 0.85 * sr);
    for (let i = 0; i < len && i0 + i < n; i++) { const t = i / sr; d[i0 + i] = 0.8 * Math.sin(2 * Math.PI * 440 * t) * Math.exp(-t * 5) * Math.min(1, (len - i) / (sr * 0.01)); }
  }
  return wavBytes(d, sr);
}
// one hit with `lead` seconds of silence in front of it
function shot(lead, sr, secs, hz) {
  const n = Math.round(((secs || 0.4) + lead) * sr), d = new Float32Array(n), i0 = Math.round(lead * sr);
  for (let i = 0; i0 + i < n; i++) { const t = i / sr; d[i0 + i] = 0.85 * Math.sin(2 * Math.PI * (hz || 330) * t) * Math.exp(-t * 9); }
  return wavBytes(d, sr);
}
// a 2 s loop that starts in the middle of a wave (its first sample is loud): a short tone at 0 s and at 1 s, silence between
function cutLoop(sr) {
  const n = 2 * sr, d = new Float32Array(n);
  [0, 1].forEach(at => { for (let i = 0; i < 0.08 * sr; i++) { const t = i / sr; d[Math.round(at * sr) + i] = 0.8 * Math.cos(2 * Math.PI * 440 * t) * Math.exp(-t * 40); } });
  return wavBytes(d, sr);
}
const WAV = {
  cut: cutLoop(24000).toString('base64'),
  loop: toneLoop(100, 2, 22050).toString('base64'),      // 2 bars at 100 BPM = 4.8 s
  shot: shot(0.05, 22050).toString('base64'),            // 50 ms of silence, then the hit
  shot2: shot(0, 22050, 0.3, 520).toString('base64')
};

// ---- the stand-in for js/controllerlink.js ------------------------------------
const STUB = `(function () {
  var App = window.App; if (!App) return;
  var calls = window.__ctl = [];
  var st = { linked: false, conn: 'none', reason: null, text: 'Controller Link is off.', wanted: false, last: null };
  App.controllerLink = {
    connect: function (by) { calls.push(['connect', by === true]); st.wanted = true; return st; },
    disconnect: function () { calls.push(['disconnect']); st = Object.assign({}, st, { linked: false, conn: 'none', reason: 'off', wanted: false }); App.emit('ctl:link', { linked: false, conn: 'none', reason: 'off' }); return st; },
    state: function () { return st; },
    quiet: function (on) { calls.push(['quiet', !!on]); return true; },
    rumble: function (side, ms, amp) { calls.push(['rumble', side, ms, amp]); return st.linked; },
    hit: function (vel, side) { calls.push(['hit', vel, side]); return st.linked; },
    btnVel: 100
  };
  // the helper says hello / the controller comes or goes
  window.__link = function (linked, conn, reason, text) {
    st = Object.assign({}, st, { linked: linked, conn: conn, reason: reason || null,
      text: text || (linked ? (conn === 'none' ? 'Controller Link is running. The controller is off or not connected.' : 'Controller linked by USB cable') : 'Controller Link is not running on this PC.') });
    App.emit('ctl:link', { linked: linked, conn: conn, reason: reason || null });
  };
})();`;

// helpers that live in the page
function helpers() {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const until = async (fn, ms) => { const t0 = performance.now(); for (;;) { let v = null; try { v = fn(); } catch (e) { v = null; } if (v) return v; if (performance.now() - t0 > (ms || 6000)) return null; await sleep(8); } };
  window.__bp = {
    sleep, until,
    file: (b64, name, type) => new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], name, { type: type == null ? 'audio/wav' : type }),
    pad: n => document.querySelector('.bp-pad[data-pad="' + n + '"]'),
    hit: (pad, vel, src) => App.emit('ctl:pad', { pad, on: true, vel: vel || 100, src: src || 'button', ts: performance.now() }),
    up: pad => App.emit('ctl:pad', { pad, on: false, vel: 100, src: 'button', ts: performance.now() }),
    tap: (pad, vel, src) => { window.__bp.hit(pad, vel, src); window.__bp.up(pad); },
    btn: name => { App.emit('ctl:btn', { name, on: true, ts: performance.now() }); App.emit('ctl:btn', { name, on: false, ts: performance.now() }); },
    shift: fn => { App.emit('ctl:btn', { name: 'view', on: true }); try { fn(); } finally { App.emit('ctl:btn', { name: 'view', on: false }); } },
    beat: () => { const E = window.SLBeatEngine; return E._.beatAt(E.audio().currentTime); },
    untilBeat: (b, ms) => until(() => window.SLBeatEngine.state().running && window.__bp.beat() >= b, ms || 9000),
    // a hit while the beat runs, kept away from the edge between two grid lines: says the line it has to land on
    hitSafe: async (pad, vel) => {
      const E = window.SLBeatEngine, grid = E.GRID[E.model.set.quant];
      for (;;) {
        const b = window.__bp.beat(), f = b / grid - Math.floor(b / grid);
        if (Math.abs(f - 0.5) > 0.2) { window.__bp.hit(pad, vel); return { b, q: Math.round(b / grid) * grid }; }
        await sleep(3);
      }
    },
    // a file dragged from the computer over an element, then dropped on it
    drop: (target, files) => {
      const dt = new DataTransfer();
      files.forEach(f => dt.items.add(f));
      const ev = type => target.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }));
      ev('dragenter'); ev('dragover');
      const mid = { types: Array.from(dt.types), drag: document.getElementById('bp-root').classList.contains('bp-filedrag'), on: target.classList.contains('drop') };
      ev('drop');
      mid.after = !document.getElementById('bp-root').classList.contains('bp-filedrag') && !document.querySelector('.bp-pad.drop');
      return mid;
    },
    // the pitch of a stretch of a buffer, from its zero crossings (Hz)
    freq: (buf, from, len) => { const d = buf.getChannelData(0), a = Math.round(from * buf.sampleRate), n = Math.round(len * buf.sampleRate); let z = 0; for (let i = a + 1; i < a + n; i++) if ((d[i - 1] < 0) !== (d[i] < 0)) z++; return z / 2 / len; },
    // what really comes out of the app (the master output), as the loudest sample since the last take()
    listen: () => {
      const c = App.getAudio(), an = c.createAnalyser(); an.fftSize = 512; c.destination.connect(an);
      const buf = new Float32Array(an.fftSize); let peak = 0;
      const id = setInterval(() => { an.getFloatTimeDomainData(buf); for (let i = 0; i < buf.length; i++) { const v = Math.abs(buf[i]); if (v > peak) peak = v; } }, 3);
      return { take: () => { const p = peak; peak = 0; return p; }, stop: () => { clearInterval(id); try { c.destination.disconnect(an); } catch (e) { /* gone */ } } };
    },
    // how loud each of these notes is in what comes out of the app right now (dB, from one long spectrum):
    // tells a C from a C sharp, so a bend can be heard, not only asked for
    spectrum: async (midis, ms) => {
      const c = App.getAudio(), an = c.createAnalyser(); an.fftSize = 16384; an.smoothingTimeConstant = 0; c.destination.connect(an);
      await sleep(ms || 450);
      const buf = new Float32Array(an.frequencyBinCount); an.getFloatFrequencyData(buf);
      try { c.destination.disconnect(an); } catch (e) { /* gone */ }
      const bw = c.sampleRate / an.fftSize;
      return midis.map(m => { const i = Math.round(440 * Math.pow(2, (m - 69) / 12) / bw); return Math.round(Math.max(buf[i - 1], buf[i], buf[i + 1])); });
    },
    // hold the page until the audio clock reads t (for the last milliseconds before a scheduled sound)
    spinTo: t => { const c = App.getAudio(), t0 = performance.now(); while (c.currentTime < t && performance.now() - t0 < 400) { /* spin */ } },
    names: () => [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(p => document.querySelector('#bp-grid .bp-pad[data-pad="' + p + '"] .bp-pad-name').textContent),
    toast: () => (document.getElementById('app-toast') || {}).textContent || '',
    shown: el => !!el && !el.hidden && getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0
  };
}
function fakeMidi() {
  window.__sent = { 'out-synth': [], 'out-lumi': [] };
  const mkIn = (id, name) => ({ id, name, state: 'connected', onmidimessage: null });
  // soundLAB's own question to the synth ("what sound is on?", F0 43 2n / 3n: a LUMI key asks it, again 4 s later while
  // no answer comes) is no music: it goes to a list of its own. What a LUMI is sent is counted down to the last byte.
  window.__asked = [];
  const ask = (id, b) => id === 'out-synth' && b[0] === 0xF0 && b[1] === 0x43 && (b[2] & 0xE0) === 0x20;
  const mkOut = (id, name) => ({ id, name, state: 'connected', send: b => { (ask(id, b) ? window.__asked : window.__sent[id]).push(Array.from(b)); } });
  const lumi = mkIn('in-lumi', 'LUMI Keys Block ALXJ (Bluetooth MIDI IN)');
  const access = {
    inputs: new Map([['in-lumi', lumi]]),
    outputs: new Map([['out-synth', mkOut('out-synth', 'MODX-1')], ['out-lumi', mkOut('out-lumi', 'LUMI Keys Block ALXJ (Bluetooth MIDI OUT)')]]),
    sysexEnabled: true, onstatechange: null
  };
  navigator.requestMIDIAccess = () => Promise.resolve(access);
  // a key of the LUMI goes down / up
  window.__key = (n, on, vel) => { if (lumi.onmidimessage) lumi.onmidimessage({ data: new Uint8Array([on ? 0x90 : 0x80, n, on ? (vel || 100) : 0]) }); };
}

async function boot(browser, o) {
  o = o || {};
  const ctx = await browser.newContext({ viewport: o.viewport || { width: 1280, height: 800 }, serviceWorkers: 'block', hasTouch: !!o.touch, isMobile: !!o.touch });
  if (o.stub !== false) await ctx.route('**/js/controllerlink.js', route => route.fulfill({ status: 200, contentType: 'application/javascript', body: STUB }));
  await ctx.addInitScript(seed => {
    if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1');
    ['help.seen', 'help.done', 'qz.landed'].forEach(k => localStorage.setItem('guitarlab.' + k, 'true'));
    for (const k in seed) localStorage.setItem('guitarlab.' + k, JSON.stringify(seed[k]));
  }, Object.assign({ 'met.bpm': 120, 'fb.root': 9, 'fb.scale': 'minorPent' }, o.seed || {}));
  await ctx.addInitScript(helpers);
  if (o.midi) await ctx.addInitScript(fakeMidi);
  if (o.init) await ctx.addInitScript(o.init);
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(o.url || env.GEAR_URL);
  await page.waitForFunction(() => window.App && App.active);
  await page.waitForTimeout(200);
  return { ctx, page, errs };
}
// open the Beat Pad tab the way a person does, and wait for the kit
async function openTab(page) {
  // (3.0: the Gear section, then its Beat Pad button)
  await page.click('#tabbar .tabbar-btn[data-group="ggear"]');
  await page.click('#subnav .subtab[data-page="beatpad"]');
  await page.waitForFunction(() => App.active === 'beatpad');
  await page.evaluate(() => SLBeatEngine.show());
  await page.waitForTimeout(150);
}
// the sound device, running (the suite's browser needs no click for it)
async function wake(page) {
  await page.evaluate(async () => { const c = App.getAudio(); await __bp.until(() => c.state === 'running', 5000); SLBeatEngine.audio(); });
}
const centre = async (page, sel) => { const b = await page.locator(sel).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width, h: b.height, left: b.x, top: b.y }; };

(async () => {
  const browser = await chromium.launch({ executablePath: env.CHROMIUM, args: ['--autoplay-policy=no-user-gesture-required'] });

  // ==========================================================================
  console.log('# soundLAB opened the usual way (3.0: one app): the Beat Pad is there, and it does nothing until it is opened');
  {
    // the real js/controllerlink.js here (stub: false): a visit that never opens the Beat Pad must not call the helper
    const { ctx, page, errs } = await boot(browser, { url: env.URL, stub: false, init: () => {
      window.__ws = []; const WS = window.WebSocket;
      window.WebSocket = function (u, p) { window.__ws.push(String(u)); return p === undefined ? new WS(u) : new WS(u, p); };
      window.WebSocket.prototype = WS.prototype;
    } });
    const a = await page.evaluate(async () => {
      for (const id of ['piano', 'fretboard', 'songs', 'vocal', 'quiz']) { App.switchTo(id); await new Promise(r => setTimeout(r, 120)); }
      const dbs = indexedDB.databases ? (await indexedDB.databases()).map(d => d.name) : [];
      const o = { active: App.active, panel: !!document.getElementById('panel-beatpad'), code: ['SLBeatPad', 'SLBeatEngine', 'SLBeatDSP', 'SLControllerLink'].filter(k => window[k]).length,
        link: !!App.controllerLink, ws: window.__ws.slice(), audio: SLBeatEngine.state().audio, samples: Object.keys(SLBeatEngine._.samples).length, dbs,
        tabs: [...document.querySelectorAll('#tabbar .tabbar-btn')].map(b => b.textContent.trim()).join('|') };
      App.switchTo('beatpad'); await new Promise(r => setTimeout(r, 400));
      o.after = [App.active, [...document.querySelectorAll('#subnav .subtab')].map(b => b.textContent.trim()).join('|'), __bp.toast()];
      o.ws2 = window.__ws.slice();
      return o;
    });
    ok(a.panel && a.code === 4 && a.link && a.tabs === 'Practice|Guitar|Keys|Voice|Songs|Gear', 'index.html holds the Beat Pad panel, its code and the controller link: ' + J([a.code, a.tabs]));
    ok(a.active === 'quiz' && a.dbs.indexOf('soundlab-beatpad') === -1 && a.ws.length === 0 && !a.audio && a.samples === 0,
      'five other pages visited: no sound database, no call to Controller Link, no kit, no audio of its own: ' + J([a.dbs, a.ws, a.samples]));
    ok(a.after[0] === 'beatpad' && a.after[1] === 'MODX Wave|Synth|Live sets|Helix|Beat Pad|MIDI' && a.after[2] === '', 'App.switchTo("beatpad") opens it in the Gear section, with nothing to explain: ' + J(a.after));
    ok(a.ws2.length === 0, 'opening the page alone still asks Controller Link for nothing (Connect was never pressed): ' + J(a.ws2));
    ok(errs.length === 0, 'no page errors in soundLAB' + (errs.length ? ': ' + errs.join(' | ') : ''));
    await ctx.close();
  }

  // ==========================================================================
  console.log('# through the old Gear link: the Gear section, and nothing at boot');
  const A = await boot(browser);
  const page = A.page;
  const b0 = await page.evaluate(async () => {
    const E = SLBeatEngine, dbs = indexedDB.databases ? (await indexedDB.databases()).map(d => d.name) : [];
    return { app: typeof App.appId, active: App.active, tabs: [...document.querySelectorAll('#subnav .subtab')].map(b => b.textContent.trim()).join('|'),
      panel: !!document.getElementById('panel-beatpad'), pads: document.querySelectorAll('#bp-grid .bp-pad').length, ctl: window.__ctl.slice(), dbs,
      audio: E.state().audio, samples: Object.keys(E._.samples).length, running: E.state().running, wanted: App.store.get('bp.linkWanted', null) };
  });
  ok(b0.app === 'undefined' && b0.tabs === 'MODX Wave|Synth|Live sets|Helix|Beat Pad|MIDI' && b0.panel && b0.pads === 12, 'the Gear section has six pages, Beat Pad among them, and its panel holds twelve pads: ' + J([b0.tabs, b0.pads]));
  ok(b0.active === 'deck' && b0.ctl.length === 0 && b0.dbs.indexOf('soundlab-beatpad') === -1 && !b0.audio && b0.samples === 0 && !b0.running,
    'nothing at boot: no call to the controller link, no database, no sound made, no audio: ' + J([b0.ctl, b0.dbs, b0.samples]));

  await openTab(page);
  const s1 = await page.evaluate(() => {
    const E = SLBeatEngine, r = n => __bp.pad(n).getBoundingClientRect(), box = n => { const b = r(n); return { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) }; };
    return { names: __bp.names(), eyebrow: document.getElementById('bp-eyebrow').textContent, key: document.getElementById('bp-key').textContent, bpm: document.getElementById('bp-bpm').textContent,
      chip: document.getElementById('ctx-btn').textContent.replace(/\s+/g, ' ').trim(),
      connect: __bp.shown(document.getElementById('bp-connect')), ctlCard: __bp.shown(document.getElementById('bp-ctl')), zones: __bp.shown(document.getElementById('bp-zones')),
      btn: document.getElementById('bp-connect-btn').textContent, hint: document.getElementById('bp-connect-hint').textContent, caps: [...document.querySelectorAll('.bp-cap')].filter(c => getComputedStyle(c).display !== 'none').length,
      typing: document.querySelectorAll('#panel-beatpad select, #panel-beatpad input[type=text], #panel-beatpad input[type=number], #panel-beatpad textarea').length,
      ctl: window.__ctl.slice(), box: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(box), mode: E.model.mode, bank: E.curBank(), kit: [1, 5, 9, 13].map(p => (E.model.slots['0:' + p] || {}).id),
      over: document.documentElement.scrollWidth > innerWidth };
  });
  ok(s1.names.join('|') === 'Kick|Low tom|Rim|Shaker|Clap|Crash|Snare|Snap|Hat|Open hat|High tom|Ride', 'bank A is a kit of twelve drum sounds the app makes itself: ' + s1.names.join(', '));
  ok(s1.eyebrow === 'Drums · bank A' && s1.mode === 'drums' && s1.bank === 0 && s1.kit.join() === 'kit:kick,kit:clap,kit:hat,kit:sub', 'it opens on Drums, bank A: ' + J([s1.eyebrow, s1.kit]));
  ok(s1.key === 'A minor pent' && s1.bpm === '120' && /A minor pent/.test(s1.chip) && /120/.test(s1.chip), 'the key and the tempo are the app\'s own (the key chip says the same): ' + J([s1.key, s1.bpm, s1.chip]));
  ok(s1.typing === 0, 'no key picker of its own, nothing to type, no small menus (no select or text field on the tab)');
  const bx = s1.box, col = (a, b) => Math.abs(bx[a - 1].x - bx[b - 1].x) <= 1, under = (a, b) => bx[b - 1].y > bx[a - 1].y + bx[a - 1].h - 2;
  ok(col(1, 2) && col(2, 3) && col(3, 4) && under(1, 2) && under(2, 3) && under(3, 4), 'the left column is LT, LB, L4, L5 from the top');
  ok(col(9, 10) && col(10, 11) && col(11, 12) && under(9, 10) && under(10, 11) && under(11, 12) && bx[8].x > bx[5].x + bx[5].w - 2, 'the right column is RT, RB, R4, R5 from the top');
  ok(bx[4].x > bx[0].x + bx[0].w - 2 && bx[5].x > bx[4].x + bx[4].w - 2 && col(5, 7) && col(6, 8) && under(5, 7) && under(6, 8) && bx[4].w > bx[0].w, 'X Y above A B in the middle, bigger than the side pads: ' + J(bx.slice(4, 8)));
  ok(s1.connect && !s1.ctlCard && !s1.zones && s1.btn === 'Connect' && /Controller Link must be running on this PC/.test(s1.hint) && s1.caps === 0,
    'no controller: one Connect card with its one-line hint; no dials, no button list, no LUMI zones, no button caps on the modes: ' + J([s1.btn, s1.hint]));
  ok(s1.ctl.length === 0, 'showing the tab alone asks the controller link for nothing (Connect was never pressed): ' + J(s1.ctl));
  ok(!s1.over, 'no sideways scroll at 1280 px');

  // ==========================================================================
  console.log('# Connect, and only what is there');
  await page.click('#bp-connect-btn');
  const c1 = await page.evaluate(() => ({ ctl: window.__ctl.slice(), wanted: App.store.get('bp.linkWanted'), btn: document.getElementById('bp-connect-btn').textContent }));
  ok(J(c1.ctl) === J([['connect', true], ['quiet', true]]) && c1.wanted === true, 'Connect asks the link once (as the user\'s own press), asks Steam to let go, and is remembered: ' + J(c1));
  const c2 = await page.evaluate(async () => {
    const o = {}, g = id => document.getElementById(id);
    window.__link(true, 'none'); await __bp.sleep(80);                      // the helper runs, the controller is off
    o.waiting = { card: __bp.shown(g('bp-connect')), btn: __bp.shown(g('bp-connect-btn')), hint: g('bp-connect-hint').textContent, ctl: __bp.shown(g('bp-ctl')) };
    window.__link(true, 'usb'); await __bp.sleep(80);
    o.usb = { card: __bp.shown(g('bp-connect')), ctl: __bp.shown(g('bp-ctl')), conn: g('bp-ctl-conn').textContent, dials: [...document.querySelectorAll('#bp-dials .bp-dial b')].map(b => b.textContent),
      cheat: document.querySelectorAll('#bp-cheat li').length, caps: [...document.querySelectorAll('.bp-cap')].filter(c => getComputedStyle(c).display !== 'none').map(c => c.textContent).join('') };
    window.__link(true, 'wireless'); await __bp.sleep(60);
    o.wireless = g('bp-ctl-conn').textContent;
    window.__link(false, 'none', 'lost', 'Controller Link stopped. Looking for it again…'); await __bp.sleep(80);
    o.lost = { card: __bp.shown(g('bp-connect')), ctl: __bp.shown(g('bp-ctl')), hint: g('bp-connect-hint').textContent, btn: g('bp-connect-btn').textContent };
    window.__link(true, 'usb'); await __bp.sleep(80);
    return o;
  });
  ok(c2.waiting.card && !c2.waiting.btn && !c2.waiting.ctl && /Switch your controller on/.test(c2.waiting.hint), 'the helper runs but the controller is off: the card says to switch it on, no button to press: ' + J(c2.waiting));
  ok(!c2.usb.card && c2.usb.ctl && c2.usb.conn === 'USB cable' && c2.usb.dials.join('|') === 'Left stick|Right stick|Left pad|Right pad' && c2.usb.cheat >= 10 && c2.usb.caps === 'XYAB',
    'the controller is there: the Connect card goes; four live readouts, the button list and the X Y A B caps come by themselves: ' + J(c2.usb));
  ok(c2.wireless === 'Wireless', 'it says how the controller is connected: ' + c2.wireless);
  ok(c2.lost.card && !c2.lost.ctl && /Looking for it again/.test(c2.lost.hint) && c2.lost.btn === 'Look again', 'the link is lost: the calm card is back with one line of where things stand: ' + J(c2.lost));

  // ==========================================================================
  console.log('# pads play');
  await wake(page);
  const p1 = await page.evaluate(async () => {
    const E = SLBeatEngine, o = {}, last = () => E.log[E.log.length - 1], vo = pad => E._.voices().filter(v => v.pad === pad && !v.fading).pop();
    window.__ctl.length = 0;
    const hits = []; App.on('bp:hit', d => hits.push(d));
    const n0 = E.log.length;
    __bp.hit(1, 100);                                       // LT
    o.down = __bp.pad(1).classList.contains('down'); o.held = !!E.held[1]; o.e1 = last(); o.n = E.log.length - n0; o.voices = E._.voices().length;
    o.lit = !!__bp.pad(1).querySelector('.bp-pad-flash').getAnimations().length;
    __bp.up(1);
    o.upOk = !__bp.pad(1).classList.contains('down') && !E.held[1];
    __bp.tap(7, 127); o.g127 = vo(7).gain; o.e7 = last();
    await __bp.sleep(40);
    __bp.tap(7, 30); o.g30 = vo(7).gain; o.retrig = E._.voices().filter(v => v.pad === 7).map(v => !!v.fading);
    __bp.hit(9, 64, 'trigger'); o.trig = { vel: last().vel, src: E.held[9].src };
    App.emit('ctl:press', { pad: 9, amt: 0.7 }); o.amt = E.held[9].amt;
    __bp.up(9);
    __bp.tap(10); const open = vo(10); __bp.tap(9); o.choke = !!open.fading;      // a closed hat ends the open hat
    o.rumble = window.__ctl.filter(c => c[0] === 'hit').map(c => c[1] + c[2]);
    o.hitEvent = hits[0];
    o.sel = __bp.pad(9).classList.contains('sel');
    E.setSetting('rumble', false); window.__ctl.length = 0; __bp.tap(3); o.quiet = window.__ctl.length; E.setSetting('rumble', true);
    o.t = E.audio().currentTime; o.when = last().when;
    return o;
  });
  ok(p1.n === 1 && p1.e1.type === 'sample' && p1.e1.id === 'kit:kick' && p1.e1.pad === 1 && p1.e1.bank === 0 && p1.e1.vel === 100 && p1.e1.src === 'live' && p1.voices >= 1,
    'a pad button down sounds its sound once, at once: ' + J(p1.e1));
  ok(p1.down && p1.held && p1.upOk && p1.lit && p1.hitEvent && p1.hitEvent.pad === 1 && p1.hitEvent.mode === 'drums', 'the pad on the screen goes down, lights on the hit and comes up with the button');
  ok(near(p1.g127, 1, 1e-6) && near(p1.g30, Math.pow(30 / 127, 1.5), 1e-6) && p1.e7.id === 'kit:snare', 'a harder hit is louder (velocity 127 vs 30): ' + J([p1.g127, +p1.g30.toFixed(4)]));
  ok(p1.retrig.length >= 2 && p1.retrig.slice(0, -1).every(Boolean) && !p1.retrig[p1.retrig.length - 1], 'a one-shot hit again starts again: the hit before is faded out: ' + J(p1.retrig));
  ok(p1.trig.vel === 64 && p1.trig.src === 'trigger' && p1.amt === 0.7, 'a trigger plays with the velocity of its pull and its partial pull is followed: ' + J([p1.trig, p1.amt]));
  ok(p1.choke, 'the closed hat chokes the open hat');
  ok(p1.rumble.join() === '100l,127r,30r,64r,100r,100r' && p1.quiet === 0, 'every hit ticks in the grip of its side, as hard as the hit; not with Rumble off: ' + J(p1.rumble));
  ok(near(p1.when, p1.t, 0.02), 'the hit is on the audio clock, not late: ' + J([p1.when, p1.t]));

  // a click, a tap of the mouse, the computer keys
  const p7 = await centre(page, '#bp-grid .bp-pad[data-pad="7"]');
  const n1 = await page.evaluate(() => SLBeatEngine.log.length);
  await page.mouse.move(p7.x, p7.y); await page.mouse.down(); await page.waitForTimeout(60);
  const m1 = await page.evaluate(() => ({ n: SLBeatEngine.log.length, e: SLBeatEngine.log[SLBeatEngine.log.length - 1], down: __bp.pad(7).classList.contains('down'), sel: __bp.pad(7).classList.contains('sel'),
    more: getComputedStyle(__bp.pad(7).querySelector('.bp-pad-more')).display !== 'none', focus: document.activeElement === __bp.pad(7) }));
  await page.mouse.up();
  ok(m1.n === n1 + 1 && m1.e.pad === 7 && m1.down && m1.sel && m1.more && !m1.focus, 'a tap on a pad plays it and selects it (its "…" button shows); the pad does not take the keyboard focus: ' + J(m1));
  await page.keyboard.down('KeyS'); await page.waitForTimeout(40);
  const k1 = await page.evaluate(() => ({ e: SLBeatEngine.log[SLBeatEngine.log.length - 1], held: !!SLBeatEngine.held[7] }));
  await page.keyboard.up('KeyS');
  await page.keyboard.press('Digit1'); await page.keyboard.press('KeyV');
  const k2 = await page.evaluate(() => ({ pads: SLBeatEngine.log.slice(-2).map(e => e.pad), held: Object.keys(SLBeatEngine.held).length }));
  ok(k1.e.pad === 7 && k1.held && k2.pads.join() === '1,12' && k2.held === 0, 'the computer keys play the pads where they sit (S = A button, 1 = LT, V = R5) and let go on key up: ' + J([k1.e.pad, k2]));

  // ==========================================================================
  console.log('# banks');
  const bk = await page.evaluate(async () => {
    const E = SLBeatEngine, o = {}, g = id => document.getElementById(id);
    window.__ctl.length = 0;
    __bp.btn('dright'); await __bp.sleep(60);
    o.b = { bank: E.curBank(), eyebrow: g('bp-eyebrow').textContent, empty: document.querySelectorAll('#bp-grid .bp-pad.empty').length, hint: g('bp-bankhint').textContent, on: document.querySelector('.bp-bank.on').textContent,
      drop: getComputedStyle(__bp.pad(3).querySelector('.bp-pad-empty')).display !== 'none' && /Drop a sound/.test(__bp.pad(3).textContent), rumble: window.__ctl.filter(c => c[0] === 'rumble').length, slide: g('bp-grid').className };
    const n0 = E.log.length; __bp.tap(5); o.silent = E.log.length - n0;
    __bp.btn('dleft'); o.a = E.curBank(); __bp.btn('dleft'); o.wrap = E.curBank(); __bp.btn('dright'); o.back = E.curBank();
    document.querySelector('.bp-bank[data-bank="2"]').click(); await __bp.sleep(40); o.click = E.curBank(); o.stored = App.store.get('bp.bank');
    E.setBank(0); await __bp.sleep(40);
    return o;
  });
  ok(bk.b.bank === 1 && bk.b.eyebrow === 'Drums · bank B' && bk.b.on === 'B' && bk.b.rumble === 1 && /bp-slide-l/.test(bk.b.slide), 'D-pad right goes to bank B: the pads slide over, one bump in the grips: ' + J(bk.b));
  ok(bk.b.empty === 12 && bk.b.drop && /Empty/.test(bk.b.hint) && bk.silent === 0, 'banks B to D start empty: twelve "+ Drop a sound" pads that make no sound');
  ok(bk.a === 0 && bk.wrap === 3 && bk.back === 0, 'D-pad left goes back, and round from A to D: ' + J([bk.a, bk.wrap, bk.back]));
  ok(bk.click === 2 && bk.stored === 2, 'a bank button picks its bank, and the bank is kept');
  // a quick sideways swipe over the pads = the next bank; the pad under the finger is taken back
  const sw = await centre(page, '#bp-grid .bp-pad[data-pad="5"]');
  await page.mouse.move(sw.x + 40, sw.y); await page.mouse.down(); await page.mouse.move(sw.x - 60, sw.y, { steps: 4 }); await page.mouse.up();
  await page.waitForTimeout(80);
  const sw1 = await page.evaluate(() => ({ bank: SLBeatEngine.curBank(), held: Object.keys(SLBeatEngine.held).length, faded: SLBeatEngine._.voices().filter(v => v.pad === 5 && v.bank === 0).every(v => v.fading) }));
  await page.mouse.move(sw.x - 40, sw.y); await page.mouse.down(); await page.mouse.move(sw.x + 60, sw.y, { steps: 4 }); await page.mouse.up();
  await page.waitForTimeout(80);
  const sw2 = await page.evaluate(() => SLBeatEngine.curBank());
  ok(sw1.bank === 1 && sw1.held === 0 && sw1.faded && sw2 === 0, 'a swipe left over the pads is the next bank, a swipe right the one before; the pad it started on is taken back: ' + J([sw1, sw2]));

  // ==========================================================================
  console.log('# pad modes: Drums, Notes, Chords, Clips');
  const md = await page.evaluate(async () => {
    const E = SLBeatEngine, o = {}, g = id => document.getElementById(id), last = () => E.log[E.log.length - 1];
    const n0 = E.log.length;
    App.emit('ctl:btn', { name: 'view', on: true });                                                                      // View held ...
    o.shiftCls = !!(await __bp.until(() => g('bp-root').classList.contains('bp-shift'), 1000));
    __bp.tap(6);                                                                                                          // ... + Y
    App.emit('ctl:btn', { name: 'view', on: false });
    await __bp.sleep(60);
    o.notes = { mode: E.model.mode, shiftCls: o.shiftCls, silent: E.log.length - n0, names: __bp.names(), sub: __bp.pad(4).querySelector('.bp-pad-sub').textContent, eyebrow: g('bp-eyebrow').textContent, on: document.querySelector('.bp-mode.on').dataset.mode,
      toast: __bp.toast(), hint: g('bp-bankhint').textContent, stored: App.store.get('bp.mode'),
      colour: __bp.pad(4).style.getPropertyValue('--bp-c') === App.colors.forPitch(57) && __bp.pad(1).style.getPropertyValue('--bp-c') === App.colors.forPitch(64) && App.colors.forPitch(57) !== App.colors.forPitch(64) };
    __bp.hit(4, 90); o.n4 = last(); o.heldNotes = (E.held[4].notes || []).slice(); __bp.up(4);
    __bp.btn('dright'); await __bp.sleep(40); o.reg = { bank: E.curBank(), first: __bp.names()[3], drums: E.model.bank, hint: g('bp-bankhint').textContent }; __bp.btn('dleft');
    // the key is the app's: View + D-pad up / down moves it for the whole app
    __bp.shift(() => __bp.btn('dup')); await __bp.sleep(60);
    o.keyUp = { root: App.store.get('fb.root'), first: __bp.names()[3], door: g('bp-key').textContent, chip: g('ctx-btn').textContent.replace(/\s+/g, ' ').trim() };
    __bp.shift(() => __bp.btn('ddown')); await __bp.sleep(60);
    o.keyBack = { root: App.store.get('fb.root'), first: __bp.names()[3] };
    __bp.shift(() => __bp.btn('dright')); await __bp.sleep(60); o.scale = App.store.get('fb.scale');
    __bp.shift(() => __bp.btn('dleft')); await __bp.sleep(60); o.scaleBack = App.store.get('fb.scale');
    __bp.shift(() => __bp.tap(7)); await __bp.sleep(60);                                                                  // View + A
    o.chords = { mode: E.model.mode, names: __bp.names(), sub: [4, 3, 2].map(p => __bp.pad(p).querySelector('.bp-pad-sub').textContent) };
    __bp.hit(4, 100); o.c4 = last(); __bp.up(4);
    // Scale Lock is for notes and chords, never for drums
    App.scaleLock.set(true); await __bp.sleep(40);
    __bp.hit(3); o.locked = last().midi.slice(); __bp.up(3);            // B dim in A minor pentatonic: only its D is in the scale
    __bp.shift(() => __bp.tap(5)); await __bp.sleep(40);                // View + X = Drums
    const n1 = E.log.length; __bp.tap(1); o.drumLocked = { mode: E.model.mode, n: E.log.length - n1, id: last().id };
    App.scaleLock.set(false);
    __bp.shift(() => __bp.tap(8)); await __bp.sleep(60);                // View + B = Clips
    o.clips = { mode: E.model.mode, loop: document.querySelectorAll('#bp-grid .bp-pad.loop').length, kind: E.kindOf('clips', 0, 1) };
    document.querySelector('.bp-mode[data-mode="drums"]').click(); await __bp.sleep(40); o.click = E.model.mode;
    return o;
  });
  ok(md.notes.mode === 'notes' && md.notes.on === 'notes' && md.notes.silent === 0 && md.notes.shiftCls && md.notes.stored === 'notes' && /^Notes\./.test(md.notes.toast),
    'View + Y = Notes; the Y press itself makes no sound; the mode is kept: ' + J([md.notes.mode, md.notes.toast, md.notes.silent, md.notes.shiftCls, md.notes.stored]));
  ok(md.notes.names.join(' ') === 'E4 D4 C4 A3 C5 D5 G4 A4 C6 A5 G5 E5' && md.notes.sub === '1' && md.notes.eyebrow === 'Notes · mid' && /Mid register/.test(md.notes.hint),
    'Notes = the notes of the app key (A minor pentatonic), low to high up each column: ' + md.notes.names.join(' '));
  ok(md.notes.colour, 'note pads wear the app\'s color of their pitch (App.colors.forPitch)');
  ok(md.n4.type === 'notes' && J(md.n4.midi) === '[57]' && md.n4.vel === 90 && J(md.heldNotes) === '[57]', 'a note pad plays its note on the synth voice, held while the button is down: ' + J(md.n4));
  ok(md.reg.bank === 2 && md.reg.first === 'A4' && md.reg.drums === 0 && /High register/.test(md.reg.hint), 'in Notes the bank buttons are the register (an octave up), and the drum bank stays where it was: ' + J(md.reg));
  ok(md.keyUp.root === 10 && /^A#|^B♭|^Bb/.test(md.keyUp.first) && md.keyUp.door !== 'A minor pent' && md.keyUp.chip.indexOf(md.keyUp.door) === 0 && md.keyBack.root === 9 && md.keyBack.first === 'A3',
    'View + D-pad up moves the APP key (the key chip says the same), down moves it back: ' + J([md.keyUp, md.keyBack]));
  ok(md.scale !== 'minorPent' && md.scaleBack === 'minorPent', 'View + D-pad right / left steps the app scale: ' + J([md.scale, md.scaleBack]));
  ok(md.chords.mode === 'chords' && md.chords.names[3] === 'Am' && md.chords.names[1] === 'C' && md.chords.sub[0] === 'i' && J(md.c4.midi) === '[57,60,64]',
    'View + A = Chords: the chords of the key (Am on L5, with its roman numeral), three notes at once: ' + J([md.chords.names, md.chords.sub, md.c4.midi]));
  ok(J(md.locked) === '[62]', 'Scale Lock on: of B dim only the note inside the scale sounds: ' + J(md.locked));
  const vw = await page.evaluate(async () => {
    const E = SLBeatEngine, g = id => document.getElementById(id), o = {};
    let panics = 0; const orig = E.panic; E.panic = function () { panics++; return orig.apply(this, arguments); };
    App.emit('ctl:btn', { name: 'qa', on: true }); o.qaShift = g('bp-root').classList.contains('bp-shift') || SLBeatPad.state().shift; App.emit('ctl:btn', { name: 'qa', on: false });
    const m0 = E.model.mode; __bp.shift(() => __bp.tap(6)); o.used = panics; o.mode = E.model.mode; o.m0 = m0;
    __bp.btn('view'); o.tapped = panics;
    E.panic = orig; E.setMode(m0);
    return o;
  });
  ok(!vw.qaShift && vw.used === 0 && vw.tapped === 1 && vw.mode === 'notes',
    'View is the shift: View + Y switches the mode without stopping the sound, View tapped alone stops all sound, Quick Access (Steam\'s button) does nothing here: ' + JSON.stringify(vw));
  ok(md.drumLocked.mode === 'drums' && md.drumLocked.n === 1 && md.drumLocked.id === 'kit:kick', 'View + X = Drums, and Scale Lock does not touch drums');
  ok(md.clips.mode === 'clips' && md.clips.loop === 12 && md.clips.kind === 'clip' && md.click === 'drums', 'View + B = Clips: every pad is a loop; a tap on a mode button does the same: ' + J(md.clips));

  // ==========================================================================
  console.log('# your own sounds: drag and drop');
  const dd = await page.evaluate(async wav => {
    const E = SLBeatEngine, o = {}, g = id => document.getElementById(id);
    E.setBank(1); await __bp.sleep(60);
    o.drag = __bp.drop(__bp.pad(5), [__bp.file(wav.loop, 'Funky_break 100.wav')]);
    o.loading = __bp.pad(5).querySelector('.bp-pad-name').textContent;
    await __bp.until(() => E.model.slots['1:5'] && E._.renders['1:5'] && E._.renders['1:5'].buf, 12000);
    await __bp.sleep(80);
    o.loop = Object.assign({}, E.model.slots['1:5']); o.loopToast = __bp.toast();
    o.loopPad = { name: __bp.pad(5).querySelector('.bp-pad-name').textContent, sub: __bp.pad(5).querySelector('.bp-pad-sub').textContent, loop: __bp.pad(5).classList.contains('loop'), sel: __bp.pad(5).classList.contains('sel') };
    __bp.drop(__bp.pad(1), [__bp.file(wav.shot, 'Vox chop.wav')]);
    await __bp.until(() => E.model.slots['1:1'], 8000); await __bp.sleep(60);
    o.shot = Object.assign({}, E.model.slots['1:1']); o.shotSub = __bp.pad(1).querySelector('.bp-pad-sub').textContent;
    __bp.drop(g('bp-grid'), [__bp.file(wav.shot2, 'Blip.wav'), __bp.file(wav.shot2, 'Blop.wav')]);          // beside the pads: the first free ones
    await __bp.until(() => E.model.slots['1:2'] && E.model.slots['1:3'], 8000); await __bp.sleep(60);
    o.free = [E.model.slots['1:2'].name, E.model.slots['1:3'].name]; o.manyToast = __bp.toast();
    const n0 = Object.keys(E.model.slots).length;
    __bp.drop(__bp.pad(4), [__bp.file(btoa('this is not a sound at all, just some words'), 'notes.txt', 'text/plain')]);
    await __bp.until(() => /cannot read that file/.test(__bp.toast()), 6000);
    o.bad = { toast: __bp.toast(), slots: Object.keys(E.model.slots).length - n0, pad: __bp.pad(4).classList.contains('empty') || /Drop a sound/.test(__bp.pad(4).textContent) };
    o.hint = g('bp-bankhint').textContent;
    o.ids = await E._.store.keys();
    o.dbs = (await indexedDB.databases()).map(d => d.name);
    E._.flush();
    return o;
  }, WAV);
  ok(dd.drag.types.indexOf('Files') !== -1 && dd.drag.drag && dd.drag.on && dd.drag.after, 'a file dragged in from the computer lights the whole grid and the pad under it; the marks go on the drop: ' + J(dd.drag));
  ok(dd.loop.name === 'Funky break 100' && dd.loopPad.name === 'Funky break 100' && dd.loopPad.sel, 'dropped on X: the sound is on that pad, named after the file: ' + J(dd.loopPad));
  ok(dd.loop.sync === true && dd.loop.bars === 2 && dd.loop.start === 0 && dd.loopPad.loop && dd.loopPad.sub === '2 bars' && /follows the tempo as a 2-bar loop/.test(dd.loopToast),
    'a sound as long as two bars is taken as a loop: Sync on, 2 bars, and it says so: ' + J([dd.loop, dd.loopToast]));
  ok(dd.shot.sync === false && near(dd.shot.start, 0.05, 0.004) && dd.shot.auto === true && /^0\.40 s$/.test(dd.shotSub), 'a short hit stays a one-shot; its beat start is put on its first hit (50 ms in), by itself: ' + J([dd.shot.start, dd.shotSub]));
  ok(dd.free.join() === 'Blip,Blop' && /2 sounds loaded/.test(dd.manyToast), 'two files dropped beside the pads go to the next free pads: ' + J(dd.free));
  ok(/cannot read that file/.test(dd.bad.toast) && dd.bad.slots === 0 && dd.bad.pad, 'a file that is no sound is refused in words, and the pad stays empty: ' + dd.bad.toast);
  ok(dd.ids.length === 4 && dd.dbs.indexOf('soundlab-beatpad') !== -1 && dd.dbs.indexOf('guitarlab-daw') === -1 && /4 sounds/.test(dd.hint), 'the files are kept in the database soundlab-beatpad; the Studio\'s old guitarlab-daw is never opened: ' + J(dd.dbs));

  // a tap on an empty pad opens the file picker
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#bp-grid .bp-pad[data-pad="12"]')]);
  await chooser.setFiles({ name: 'Picked.wav', mimeType: 'audio/wav', buffer: Buffer.from(WAV.shot2, 'base64') });
  await page.waitForFunction(() => SLBeatEngine.model.slots['1:12']);
  ok(await page.evaluate(() => SLBeatEngine.model.slots['1:12'].name) === 'Picked', 'a tap on an empty pad opens the file picker, and the picked sound lands on that pad');

  // drag a pad onto another pad = swap
  const from = await centre(page, '#bp-grid .bp-pad[data-pad="1"]'), to = await centre(page, '#bp-grid .bp-pad[data-pad="4"]');
  await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(from.x, from.y + 30, { steps: 2 });
  await page.mouse.move(to.x, to.y, { steps: 5 });
  const dg = await page.evaluate(() => ({ ghost: __bp.shown(document.getElementById('bp-ghost')) && document.getElementById('bp-ghost').textContent, target: __bp.pad(4).classList.contains('droptarget'), src: __bp.pad(1).classList.contains('dragsrc') }));
  await page.mouse.up(); await page.waitForTimeout(80);
  const sp = await page.evaluate(() => { const E = SLBeatEngine, o = { a: (E.model.slots['1:1'] || {}).name || null, b: (E.model.slots['1:4'] || {}).name, toast: __bp.toast(), undo: E.state().undoLabel, sheet: SLBeatPad.state().sheet };
    E.undo(); o.back = [(E.model.slots['1:1'] || {}).name, (E.model.slots['1:4'] || {}).name || null]; return o; });
  ok(dg.ghost === 'Vox chop' && dg.target && dg.src, 'a pad dragged to another pad carries its name along and lights where it will land: ' + J(dg));
  ok(sp.a === null && sp.b === 'Vox chop' && /Swapped LT and L5/.test(sp.toast) && sp.undo === 'swap' && !sp.sheet && J(sp.back) === '["Vox chop",null]', 'dropped there, the two pads swap; Undo swaps them back: ' + J(sp));

  // it is all still there after a reload
  await page.reload(); await page.waitForFunction(() => window.App && App.active);
  await page.waitForFunction(() => App.active === 'beatpad');
  await page.evaluate(() => SLBeatEngine.show()); await page.waitForTimeout(250);
  const rl = await page.evaluate(async () => { const E = SLBeatEngine; await __bp.until(() => E._.renders['1:5'] && E._.renders['1:5'].buf, 12000);
    return { bank: E.curBank(), names: __bp.names().filter(Boolean), dec: !!(E._.samples[E.model.slots['1:5'].id] || {}).buf, miss: document.querySelectorAll('#bp-grid .bp-pad.missing').length, ids: (await E._.store.keys()).length, ctl: window.__ctl.slice(), render: !!E._.renders['1:5'].buf }; });
  ok(rl.bank === 1 && rl.names.join() === 'Vox chop,Blip,Blop,Funky break 100,Picked' && rl.dec && rl.miss === 0 && rl.ids === 5 && rl.render, 'after a reload Gear opens on the tab again with every sound back on its pad, read from the database: ' + J(rl.names));
  ok(J(rl.ctl) === J([['connect', false], ['quiet', true]]), 'and because Connect was pressed once, the tab now connects by itself, silently, when it shows: ' + J(rl.ctl));
  await page.evaluate(() => window.__link(true, 'usb'));
  await wake(page);

  // ==========================================================================
  console.log('# clock sync: a loop follows the tempo, its pitch stays');
  const cs = await page.evaluate(async () => {
    const E = SLBeatEngine, o = {}, R = () => E._.renders['1:5'], g = id => document.getElementById(id);
    const beats = buf => { const m = SLBeatDSP.mixMono([buf.getChannelData(0)]); return SLBeatDSP.onsets(m, buf.sampleRate).map(s => s / buf.sampleRate); };
    const onBeat = (list, beat, n) => { let worst = 0; for (let k = 0; k < n; k++) { let best = 9; list.forEach(t => { best = Math.min(best, Math.abs(t - k * beat)); }); worst = Math.max(worst, best); } return worst; };
    const src = E._.samples[E.model.slots['1:5'].id].buf;
    o.src = { dur: src.duration, hz: __bp.freq(src, 0.03, 0.15) };
    o.at120 = { bpm: R().bpm, dur: R().buf.duration, hz: __bp.freq(R().buf, 0.03, 0.15), off: onBeat(beats(R().buf), 0.5, 8), direct: R().direct };
    // the tempo moves in the app's own key menu: the loop is made again for it
    let n0 = E.state().renders;
    App.ctx(true); const t = g('cx-bpm'); t.value = '90'; t.dispatchEvent(new Event('change', { bubbles: true })); App.ctx(false);
    o.busy = await __bp.until(() => __bp.pad(5).classList.contains('busy') || R().bpm === 90, 3000);
    await __bp.until(() => R().bpm === 90 && R().buf && !R().pendingSig, 12000);
    o.at90 = { bpm: R().bpm, dur: R().buf.duration, hz: __bp.freq(R().buf, 0.03, 0.15), off: onBeat(beats(R().buf), 60 / 90, 8), made: E.state().renders - n0, shown: g('bp-bpm').textContent, store: App.store.get('met.bpm') };
    // tap tempo (Menu) writes the same one tempo: three taps half a second apart = 120... here 0.25 s apart = 240
    n0 = E.state().renders;
    const real = performance.now.bind(performance); let fake = 5000; performance.now = () => fake;
    try { __bp.btn('menu'); fake += 250; __bp.btn('menu'); fake += 250; __bp.btn('menu'); } finally { performance.now = real; }
    await __bp.until(() => g('bp-bpm').textContent === '240', 1000);
    o.tap = { store: App.store.get('met.bpm'), shown: g('bp-bpm').textContent, chip: g('ctx-btn').textContent.replace(/\s+/g, ' ').trim() };
    await __bp.until(() => R().bpm === 240 && R().buf && !R().pendingSig, 12000);
    o.at240 = { dur: R().buf.duration, made: E.state().renders - n0 };
    // a sound whose length already fits needs no copy: 2 bars at 100 BPM are its own 4.8 s
    E.setTempo(100); await __bp.until(() => R().bpm === 100 && !R().pendingSig, 8000);
    o.at100 = { direct: R().direct, buf: !!R().buf };
    E.setTempo(240); await __bp.until(() => R().bpm === 240 && R().buf && !R().pendingSig, 12000);
    return o;
  });
  ok(near(cs.src.dur, 4.8, 0.01) && near(cs.src.hz, 440, 8), 'the dropped loop: 4.8 s (2 bars at 100 BPM), a 440 Hz note on every beat: ' + J(cs.src));
  ok(cs.at120.bpm === 120 && near(cs.at120.dur, 4.0, 0.002) && !cs.at120.direct, 'at 120 BPM its copy lasts exactly 2 bars of 120 (4.000 s): ' + J(cs.at120));
  ok(near(cs.at120.hz, 440, 14) && cs.at120.off < 0.015, 'made shorter WITHOUT a pitch change (still 440 Hz, not 528), every beat still on its beat (worst ' + (cs.at120.off * 1000).toFixed(1) + ' ms)');
  ok(cs.at90.bpm === 90 && near(cs.at90.dur, 16 / 3, 0.002) && cs.at90.made === 1 && cs.at90.shown === '90' && cs.at90.store === 90 && !!cs.busy,
    'the tempo set to 90 in the key menu: the loop is rendered again, once, for 90 (5.333 s): ' + J(cs.at90));
  ok(near(cs.at90.hz, 440, 14) && cs.at90.off < 0.015, 'made longer without a pitch change (440 Hz, not 396), beats on the beat (worst ' + (cs.at90.off * 1000).toFixed(1) + ' ms)');
  ok(cs.tap.store === 240 && cs.tap.shown === '240' && /240/.test(cs.tap.chip) && near(cs.at240.dur, 2.0, 0.002) && cs.at240.made === 1,
    'Menu = tap tempo: three taps a quarter second apart set the app tempo to 240, and the loop follows: ' + J([cs.tap, cs.at240]));
  ok(cs.at100.direct === true && cs.at100.buf === false, 'at its own tempo the sound itself is played, no copy is made: ' + J(cs.at100));

  console.log('# loops start on the bar');
  const lp = await page.evaluate(async () => {
    const E = SLBeatEngine, o = {}, clip = pad => E.log.filter(x => x.type === 'clip' && x.pad === pad), g = id => document.getElementById(id);
    const claims = []; App.on('transport:claim', d => claims.push(d.owner));
    const n0 = E.log.length;
    __bp.tap(5);                                            // a synced pad in Drums = a loop: it starts the beat
    o.first = { running: E.state().running, claims: claims.slice(), state: E.padInfo(5).state };
    await __bp.untilBeat(0.6);
    o.playing = { cls: __bp.pad(5).classList.contains('playing'), play: g('bp-play').textContent.trim(), root: g('bp-root').classList.contains('bp-running') };
    await __bp.untilBeat(5.3);
    __bp.tap(1);                                            // a one-shot over it plays at once
    o.shot = { e: E.log[E.log.length - 1], beat: __bp.beat(), now: E.audio().currentTime };
    // the tempo moves while the loop sounds: it follows at once, then its new copy takes over
    const v = E._.clips['1:5'].voices[E._.clips['1:5'].voices.length - 1];
    E.setTempo(200); await __bp.sleep(30);
    o.follow = { rate: v.v.src.playbackRate.value, base: v.base };
    await __bp.untilBeat(16.4);
    const it = clip(5).slice(-3);
    o.iters = clip(5).map(x => ({ beat: x.beat, rate: +x.rate.toFixed(4), dur: +x.dur.toFixed(4) }));
    o.gap = it[2].when - it[1].when;
    __bp.tap(5);                                            // press again: it stops at the end of the bar
    o.stopping = { state: E.padInfo(5).state, stopB: E._.clips['1:5'].stopB, cls: (await __bp.until(() => __bp.pad(5).classList.contains('stopping'), 1000)) === true };
    await __bp.untilBeat(o.stopping.stopB + 0.4);
    o.stopped = { clip: !!E._.clips['1:5'], more: clip(5).filter(x => x.beat >= o.stopping.stopB - 1e-6).length, running: E.state().running };
    __bp.btn('dup'); o.end = E.state().running;
    E.setTempo(240); await __bp.until(() => E._.renders['1:5'].bpm === 240 && E._.renders['1:5'].buf && !E._.renders['1:5'].pendingSig, 12000);
    o.n = E.log.length - n0;
    return o;
  });
  ok(lp.first.running && lp.first.claims.indexOf('beatpad') !== -1 && lp.playing.cls && lp.playing.play === 'Stop' && lp.playing.root, 'a loop pad starts the beat (the Beat Pad claims the transport); the pad shows it is playing, Play reads Stop: ' + J([lp.first, lp.playing]));
  ok(lp.iters[0].beat === 0 && lp.iters[0].rate === 1 && near(lp.iters[0].dur, 2.0, 0.001) && lp.iters[1].beat === 8, 'the loop starts on the one and comes round every 2 bars, at its own pitch (rate 1): ' + J(lp.iters.slice(0, 3)));
  ok(lp.shot.e.type === 'sample' && lp.shot.e.pad === 1 && lp.shot.e.bank === 1 && lp.shot.e.src === 'live' && lp.shot.e.when - lp.shot.now < 0.03 && lp.shot.beat > 5.3 && lp.shot.beat < 7.5,
    'a one-shot over the loop plays at once, not on the bar (pressed at beat ' + lp.shot.beat.toFixed(2) + ', sounds ' + Math.round((lp.shot.e.when - lp.shot.now) * 1000) + ' ms later)');
  ok(near(lp.follow.rate, lp.follow.base * 200 / 240, 1e-3), 'the tempo moved to 200 while it sounds: the loop follows at once: ' + J(lp.follow));
  ok(near(lp.gap, 8 * 60 / 200, 0.002) && near(lp.iters[lp.iters.length - 1].dur, 2.4, 0.002) && lp.iters[lp.iters.length - 1].rate === 1, 'and its next rounds are the new copy, exactly 2 bars of 200 apart (2.400 s), back at rate 1: ' + J([+lp.gap.toFixed(4), lp.iters.slice(-2)]));
  ok(lp.stopping.state === 'stopping' && lp.stopping.stopB % 4 === 0 && lp.stopping.cls && !lp.stopped.clip && lp.stopped.more === 0 && lp.stopped.running && lp.end === false,
    'pressed again, the loop plays to the end of its bar and stops there; the beat goes on until D-pad up stops it: ' + J([lp.stopping, lp.stopped]));

  const cl = await page.evaluate(async () => {
    const E = SLBeatEngine, o = {}, clip = pad => E.log.filter(x => x.type === 'clip' && x.pad === pad && x.bank === 0);
    E.setBank(0); E.setMode('clips'); await __bp.sleep(40);
    const n0 = E.log.length;
    __bp.tap(1);                                            // Clips: the kick is a loop of one bar
    await __bp.untilBeat(5.2);
    __bp.tap(7); o.joinBar = E._.clips['0:7'].startB; o.queued = E.padInfo(7).state;
    E.setSetting('launch', 'beat');
    await __bp.untilBeat(8.3);
    __bp.tap(9); o.joinBeat = E._.clips['0:9'].startB; E.setSetting('launch', 'bar');
    await __bp.untilBeat(12.3);
    const k = clip(1);
    o.kick = k.map(x => x.beat); o.gap = k[1].when - k[0].when; o.snare = clip(7).map(x => x.beat)[0]; o.hat = clip(9).map(x => x.beat)[0];
    __bp.btn('view');                                        // View = everything silent, now
    o.panic = { running: E.state().running, clips: Object.keys(E._.clips).length, voices: E._.voices().filter(v => !v.fading).length };
    E.setMode('drums'); await __bp.sleep(40);
    return o;
  });
  ok(cl.kick.slice(0, 3).join() === '0,4,8' && near(cl.gap, 1.0, 0.001), 'in Clips a pad is a loop of one bar: the kick sounds on every bar, exactly one bar apart: ' + J([cl.kick, +cl.gap.toFixed(4)]));
  ok(cl.joinBar === 8 && cl.queued === 'queued' && cl.snare === 8, 'a loop launched in the middle of a bar waits for the next bar (queued, then on beat 8): ' + J([cl.joinBar, cl.snare]));
  ok(cl.joinBeat === 9 && cl.hat === 9, 'with "Loops start on: the next beat" it joins on the next beat (9): ' + J([cl.joinBeat, cl.hat]));
  ok(!cl.panic.running && cl.panic.clips === 0 && cl.panic.voices === 0, 'View stops all sound at once: ' + J(cl.panic));

  // ==========================================================================
  console.log('# the sound editor: beat start, end, sync, length');
  await page.evaluate(async () => { SLBeatEngine.setBank(1); await __bp.sleep(60); });
  const lpPad = await centre(page, '#bp-grid .bp-pad[data-pad="1"]');
  await page.mouse.move(lpPad.x, lpPad.y); await page.mouse.down(); await page.waitForTimeout(620); await page.mouse.up();   // hold still = the editor
  await page.waitForTimeout(380);
  const e0 = await page.evaluate(() => { const g = id => document.getElementById(id), w = g('bp-wave').getBoundingClientRect(), m = g('bp-m-start').getBoundingClientRect(), n = g('bp-m-end').getBoundingClientRect(), st = SLBeatPad.state();
    const cv = g('bp-wave-c'), px = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let ink = 0; for (let i = 3; i < px.length; i += 4) if (px[i] > 40) ink++;
    return { sheet: st.sheet, title: g('bp-ed-title').textContent, where: g('bp-ed-where').textContent, info: g('bp-ed-info').textContent, left: w.left, top: w.top, width: w.width, height: w.height, mx: m.left, ex: n.left, v0: st.editor.v0, v1: st.editor.v1,
      start: SLBeatEngine.model.slots['1:1'].start, ink, sync: g('bp-ed-sync').getAttribute('aria-checked'), bars: __bp.shown(g('bp-ed-barsrow')), chip: document.getElementById('ctx-btn').disabled, modal: !!document.querySelector('#bp-ed [aria-modal="true"]'),
      big: w.height >= 150 && w.width >= 400, grip: parseFloat(getComputedStyle(g('bp-m-start'), '::before').width) }; });
  ok(e0.sheet === 'ed' && e0.title === 'Vox chop' && e0.where === 'Bank B · LT' && e0.modal && e0.chip, 'holding a pad opens its editor as a bottom sheet (the key chip waits behind it): ' + J([e0.title, e0.where]));
  ok(e0.big && e0.ink > 2000 && near(e0.mx - e0.left, e0.start / (e0.v1 - e0.v0) * e0.width, 1.5) && e0.grip >= 44 && /on the first hit/.test(e0.info) && e0.sync === 'false' && !e0.bars,
    'a big waveform is drawn, the Beat 1 marker stands on the first hit and has a finger-wide grip (' + e0.grip + ' px): ' + J([Math.round(e0.width), Math.round(e0.height), e0.info]));
  // drag the Beat 1 marker to the right
  const my = e0.top + e0.height * 0.62, DX = 170;
  await page.mouse.move(e0.mx + 5, my); await page.mouse.down(); await page.mouse.move(e0.mx + 5 + DX, my, { steps: 8 }); await page.mouse.up();
  await page.waitForTimeout(120);
  const e1 = await page.evaluate(() => { const E = SLBeatEngine, s = E.model.slots['1:1'], a = E.log[E.log.length - 1];
    return { start: s.start, auto: s.auto, undo: E.state().undoLabel, audition: { src: a.src, offset: a.offset, dur: a.dur }, info: document.getElementById('bp-ed-info').textContent, mx: document.getElementById('bp-m-start').getBoundingClientRect().left }; });
  const want = e0.start + DX / e0.width * (e0.v1 - e0.v0);
  ok(near(e1.start, want, 0.003) && e1.auto === false && near(e1.mx - e0.mx, DX, 2), 'the marker dragged ' + DX + ' px: the beat start moves with it, to ' + e1.start.toFixed(3) + ' s (expected ' + want.toFixed(3) + ')');
  ok(e1.audition.src === 'audition' && near(e1.audition.offset, e1.start, 1e-6) && near(e1.audition.dur, 0.45 - e1.start, 0.002), 'let go, it plays from the new beat start so it can be heard: ' + J(e1.audition));
  // the end handle, dragged in from the right edge
  await page.mouse.move(e0.ex - 6, my); await page.mouse.down(); await page.mouse.move(e0.ex - 6 - 120, my, { steps: 6 }); await page.mouse.up();
  await page.waitForTimeout(80);
  const e2 = await page.evaluate(async () => {
    const E = SLBeatEngine, o = {}, g = id => document.getElementById(id), s = () => E.model.slots['1:1'], last = () => E.log[E.log.length - 1];
    o.end = s().end; o.undoEnd = E.state().undoLabel;
    g('bp-m-start').focus(); g('bp-m-start').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })); o.nudge = s().start;
    SLBeatPad.closeSheet(); await __bp.sleep(40);
    __bp.tap(1); o.hit = { offset: last().offset, dur: last().dur, src: last().src };
    o.sub = __bp.pad(1).querySelector('.bp-pad-sub').textContent;
    return o;
  });
  ok(near(e2.end, 0.45 - 120 / e0.width * (e0.v1 - e0.v0), 0.003) && e2.undoEnd === 'loop end', 'the End handle dragged in cuts the tail: the sound now ends at ' + (e2.end || 0).toFixed(3) + ' s');
  ok(near(e2.nudge, e1.start + 0.001, 1e-6), 'the marker moves with the arrow keys too, a millisecond a press');
  ok(e2.hit.src === 'live' && near(e2.hit.offset, e2.nudge, 1e-6) && near(e2.hit.dur, e2.end - e2.nudge, 1e-6) && e2.hit.offset > e0.start + 0.05,
    'the pad now plays from the moved beat start to the moved end (offset ' + e2.hit.offset.toFixed(3) + ' s, was ' + e0.start.toFixed(3) + '): ' + J(e2.hit));
  // the "…" button of the selected pad opens the same editor; Auto, Sync, length, volume, pitch, Remove
  await page.click('#bp-grid .bp-pad[data-pad="1"] .bp-pad-more'); await page.waitForTimeout(350);
  const e3 = await page.evaluate(async () => {
    const E = SLBeatEngine, o = {}, g = id => document.getElementById(id), s = () => E.model.slots['1:1'], last = () => E.log[E.log.length - 1];
    const range = (id, v) => { const el = g(id); el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
    o.open = SLBeatPad.state().sheet;
    E.undo(); o.undo1 = s().start;                    // the arrow-key nudge
    E.undo(); o.undo2 = s().end;                      // the End handle: one step for the whole drag
    E.undo(); o.undo3 = { start: s().start, auto: s().auto }; // the Beat 1 drag: one step
    g('bp-m-start').focus(); g('bp-m-start').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true, cancelable: true })); o.moved = s().start;
    g('bp-ed-auto').click(); await __bp.sleep(30); o.auto = { start: s().start, auto: s().auto };
    range('bp-ed-vol', 50); o.vol = s().vol; __bp.tap(1); o.gain = E._.voices().filter(v => v.pad === 1 && !v.fading).pop().gain;
    range('bp-ed-pitch', 7); o.pitch = s().pitch; await __bp.sleep(30); o.rate = last().rate; o.pitchNote = g('bp-ed-pitchnote').textContent;
    range('bp-ed-pitch', 0); range('bp-ed-vol', 100);
    g('bp-ed-sync').click(); await __bp.sleep(40);
    o.sync = { on: s().sync, sw: g('bp-ed-sync').getAttribute('aria-checked'), row: __bp.shown(g('bp-ed-barsrow')), kind: E.kindOf('drums', 1, 1), note: g('bp-ed-barsnote').textContent };
    document.querySelector('#bp-ed-bars [data-bars="4"]').click(); await __bp.sleep(30); o.bars = { bars: s().bars, on: document.querySelector('#bp-ed-bars .on').dataset.bars };
    g('bp-ed-sync').click(); await __bp.sleep(30); o.syncOff = s().sync;
    return o;
  });
  ok(e3.open === 'ed', 'the "…" button on the selected pad opens the same editor');
  ok(near(e3.undo1, e1.start, 1e-6) && e3.undo2 === null && near(e3.undo3.start, e0.start, 1e-6) && e3.undo3.auto === true, 'Undo takes the edits back one whole drag at a time: ' + J([e3.undo1, e3.undo2, e3.undo3]));
  ok(near(e3.moved, e0.start + 0.01, 1e-6) && near(e3.auto.start, e0.start, 1e-6) && e3.auto.auto === true, 'Auto puts a moved beat start back on the first hit: ' + J([e3.moved, e3.auto]));
  ok(e3.vol === 0.5 && near(e3.gain, 0.5 * Math.pow(100 / 127, 1.5), 1e-6) && e3.pitch === 7 && near(e3.rate, Math.pow(2, 7 / 12), 1e-6) && /\+7 half steps/.test(e3.pitchNote), 'the Volume and Pitch sliders set the pad\'s level and pitch: ' + J([e3.vol, e3.pitch, e3.pitchNote]));
  ok(e3.sync.on && e3.sync.sw === 'true' && e3.sync.row && e3.sync.kind === 'clip' && /Its own tempo is/.test(e3.sync.note) && e3.bars.bars === 4 && e3.bars.on === '4' && e3.syncOff === false,
    'the Sync switch makes the sound a loop that follows the tempo and shows the loop length chips (1 2 4 8): ' + J([e3.sync, e3.bars]));
  // the beat start of a synced loop: moving it makes a new copy from the new start
  const e4 = await page.evaluate(async () => {
    const E = SLBeatEngine, o = {}, R = () => E._.renders['1:5'];
    SLBeatPad.openEditor(1, 5); await __bp.sleep(80);
    o.grid = !!document.getElementById('bp-ed-barsrow') && __bp.shown(document.getElementById('bp-ed-barsrow'));
    const sig0 = R().sig, n0 = E.state().renders;
    E.editSlot(1, 5, { start: 0.6, label: 'beat start' });               // one beat of the loop later
    await __bp.until(() => R().sig !== sig0 && R().buf && !R().pendingSig, 12000);
    o.made = E.state().renders - n0; o.from = +R().sig.split('|')[1]; o.dur = R().buf.duration; o.reg = E.wave(1, 5).region;
    E.undo(); await __bp.until(() => R() && R().sig === sig0 && !R().pendingSig, 12000); o.back = R().sig === sig0;
    document.querySelector('#bp-ed [data-close]:not(.bp-sheet-back)').click(); await __bp.sleep(40); o.closed = SLBeatPad.state().sheet;
    o.chip = document.getElementById('ctx-btn').disabled;
    return o;
  });
  ok(e4.made === 1 && e4.from === Math.round(0.6 * 48000) && near(e4.dur, 2.0, 0.002) && near(e4.reg.s0, 0.6, 1e-6) && e4.back,
    'a synced loop\'s beat start moved by a beat: a new copy is made from there, still exactly 2 bars long; Undo brings the old one back: ' + J(e4));
  ok(e4.closed === null && e4.chip === false, 'Done closes the sheet and the key chip works again');
  // Remove, and Undo
  const rm = await page.evaluate(async () => {
    const E = SLBeatEngine, o = {}, id = E.model.slots['1:3'].id;
    SLBeatPad.openEditor(1, 3); await __bp.sleep(60);
    document.getElementById('bp-ed-remove').click(); await __bp.sleep(60);
    o.gone = !E.model.slots['1:3']; o.sheet = SLBeatPad.state().sheet; o.toast = __bp.toast(); o.empty = __bp.pad(3).classList.contains('empty'); o.freed = E._.samples[id].buf === null;
    document.getElementById('bp-undo').click(); await __bp.until(() => E.model.slots['1:3'] && E._.samples[id].buf, 6000); await __bp.sleep(60);
    o.back = (E.model.slots['1:3'] || {}).name; o.decoded = !!E._.samples[id].buf; o.undoToast = __bp.toast();
    const n0 = E.log.length; __bp.tap(3); o.plays = E.log.length - n0;
    return o;
  });
  ok(rm.gone && rm.sheet === null && rm.empty && /Removed from L4\. Undo brings it back/.test(rm.toast) && rm.freed, 'Remove empties the pad, says so, and frees the decoded sound from memory: ' + rm.toast);
  ok(rm.back === 'Blop' && rm.decoded && rm.plays === 1 && /Undid the removed sound/.test(rm.undoToast), 'the Undo button brings the removed sound back, and it plays: ' + rm.undoToast);

  // ==========================================================================
  console.log('# record: count-in, quantize, loop, overdub, undo the last take');
  const rec = await page.evaluate(async () => {
    const E = SLBeatEngine, o = { counts: [] }, g = id => document.getElementById(id), ev = () => JSON.parse(JSON.stringify(E.model.pat.events));
    const pat = () => E.log.filter(x => x.src === 'pattern').map(x => ({ pad: x.pad, b: E._.beatAt(x.when), vel: x.vel }));
    E.setBank(0); E.setMode('drums'); E.setSetting('quant', '16'); E.setSetting('click', true);
    E.clearPattern();
    document.querySelector('#bp-patbars [data-patbars="1"]').click(); await __bp.sleep(40);
    await __bp.sleep(40); o.bars = { bars: E.model.pat.bars, cells: document.querySelectorAll('#bp-ruler .bp-ruler-track i').length * 4 };
    App.on('bp:count', d => o.counts.push(d.n + '/' + d.of));
    window.__ctl.length = 0;
    E.log.length = 0;
    __bp.btn('ddown');                                                  // D-pad down: one bar of count-in, then record
    const s0 = E.state();
    o.start = { running: s0.running, recording: s0.recording, counting: s0.counting, met: App.metronome.running() };
    await __bp.untilBeat(-2.6);
    o.recLabel = g('bp-rec').textContent.trim(); o.countCls = g('bp-rec').classList.contains('counting');
    __bp.tap(3);                                                        // a hit inside the count-in is not kept
    await __bp.untilBeat(0.05);
    o.afterCount = { events: E.model.pat.events.length, counting: E.state().counting, recCls: !!(await __bp.until(() => g('bp-rec').classList.contains('on') && !g('bp-rec').classList.contains('counting'), 600)), ticks: window.__ctl.filter(c => c[0] === 'rumble' && c[1] === 'both' && (c[2] === 44 || c[2] === 24)).map(c => c[2]) };
    const h1 = await __bp.hitSafe(1, 110); __bp.up(1);
    await __bp.untilBeat(1.3); const h2 = await __bp.hitSafe(7, 90); __bp.up(7);
    await __bp.untilBeat(2.55); const h3 = await __bp.hitSafe(9, 70); __bp.up(9);
    o.hits = [h1, h2, h3]; o.take1 = ev(); o.inPass = pat().length;
    await __bp.sleep(120);
    o.cells = [...document.querySelectorAll('#bp-lanes .bp-note')].length;
    await __bp.untilBeat(7.7);                                          // the loop came round: the hits play back by themselves
    o.replay = pat();
    __bp.btn('dup');                                                    // D-pad up: stop
    o.stopped = { running: E.state().running, recording: E.state().recording, undo: E.state().undoLabel, met: App.metronome.running() };
    E._.flush(); o.stored = (App.store.get('bp.pat') || { events: [] }).events.length;
    // play it, and add a second take over it
    E.log.length = 0;
    __bp.btn('dup');
    o.play = { running: E.state().running, recording: E.state().recording };
    await __bp.untilBeat(3.8);
    o.played = pat();
    E.setSetting('quant', '8');
    __bp.btn('ddown');                                                  // record while it plays = overdub
    o.over = { recording: E.state().recording, counting: E.state().counting, met: App.metronome.running() };
    const h4 = await __bp.hitSafe(5, 100); __bp.up(5);
    o.h4 = h4; o.take2 = ev();
    __bp.btn('ddown');                                                  // record off, the loop plays on
    o.overEnd = { recording: E.state().recording, running: E.state().running, undo: E.state().undoLabel };
    __bp.btn('dup');
    __bp.shift(() => __bp.tap(2)); o.undo1 = ev(); o.undoToast = __bp.toast();       // View + LB = undo
    __bp.shift(() => __bp.tap(2)); o.undo2 = ev();
    E.setSetting('quant', '16');
    return o;
  });
  ok(rec.bars.bars === 1 && rec.bars.cells === 16, 'the loop length chips set the pattern to 1 bar (4 beats on the loop editor\'s ruler)');
  ok(rec.start.running && rec.start.recording && rec.start.counting && rec.start.met === true && rec.counts.join() === '1/4,2/4,3/4,4/4',
    'D-pad down counts one bar in on the app\'s own metronome (App.metronome), then records: ' + J([rec.start, rec.counts]));
  ok(/^Count \d$/.test(rec.recLabel) && rec.countCls && rec.afterCount.events === 0 && !rec.afterCount.counting && rec.afterCount.recCls && rec.afterCount.ticks.join() === '44,24,24,24',
    'the count is shown on the Record button and ticks in the grips (a strong one on 1); a hit during the count is not recorded: ' + J([rec.recLabel, rec.afterCount]));
  const qOk = rec.hits.every((h, i) => { const e = rec.take1[i]; return e && near(e.b, ((h.q % 4) + 4) % 4, 1e-6) && near(e.b * 4, Math.round(e.b * 4), 1e-6); });
  ok(rec.take1.length === 3 && qOk && rec.take1.map(e => e.pad + ':' + e.vel).join() === '1:110,7:90,9:70' && rec.take1.every(e => e.bank === 0 && e.mode === 'drums'),
    'three hits land on the nearest sixteenth, with their pad and velocity: played at ' + rec.hits.map(h => h.b.toFixed(3)).join(', ') + ' -> kept at ' + rec.take1.map(e => e.b).join(', '));
  ok(rec.inPass === 0 && rec.cells >= 2, 'a hit just played by hand is not played a second time by the loop in the same round; the loop editor shows the hits: ' + J([rec.inPass, rec.cells]));
  const rp = rec.take1.map(e => rec.replay.filter(x => x.pad === e.pad && near(x.b, 4 + e.b, 0.004) && x.vel === e.vel).length);
  ok(rp.every(n => n === 1) && rec.replay.every(x => near(x.b * 4, Math.round(x.b * 4), 0.02)), 'the next time round every hit plays back by itself, exactly on its grid line: ' + J(rec.replay.map(x => x.pad + '@' + x.b.toFixed(3))));
  ok(!rec.stopped.running && !rec.stopped.recording && rec.stopped.undo === 'take' && rec.stopped.met === false && rec.stored === 3, 'D-pad up stops; the take is one Undo step, the click stops with it, the loop is saved: ' + J(rec.stopped));
  ok(rec.play.running && !rec.play.recording && rec.take1.every(e => rec.played.some(x => x.pad === e.pad && near(x.b, e.b, 0.004))), 'D-pad up plays the loop from the one: ' + J(rec.played.map(x => x.pad + '@' + x.b.toFixed(3))));
  const e4q = rec.take2[3];
  ok(rec.over.recording && !rec.over.counting && rec.take2.length === 4 && e4q && e4q.pad === 5 && near(e4q.b, ((rec.h4.q % 4) + 4) % 4, 1e-6) && near(e4q.b * 2, Math.round(e4q.b * 2), 1e-6),
    'Record while it plays adds to the loop with no count-in (overdub); with "Record snaps to 1/8" the new hit lands on an eighth: ' + J([rec.h4.b.toFixed(3), e4q && e4q.b]));
  ok(!rec.overEnd.recording && rec.overEnd.running && rec.overEnd.undo === 'take', 'Record again ends the take, the loop plays on');
  ok(rec.undo1.length === 3 && J(rec.undo1.map(e => e.pad)) === '[1,7,9]' && /Undid the last take/.test(rec.undoToast) && rec.undo2.length === 0,
    'View + View undoes the last take only (the first three hits stay); once more takes the first take back too: ' + J([rec.undo1.length, rec.undo2.length]));

  const rc2 = await page.evaluate(async () => {
    const E = SLBeatEngine, o = {}, ev = () => JSON.parse(JSON.stringify(E.model.pat.events));
    // no click while recording: the metronome only counts in
    E.setSetting('click', false);
    document.getElementById('bp-rec').click();
    await __bp.untilBeat(1.2);
    o.noClick = { met: App.metronome.running(), recording: E.state().recording, running: E.state().running };
    // a held note is as long as it was held; the Clear button; a foreign transport takes the beat away
    E.setMode('notes');
    const h = await __bp.hitSafe(4, 100); await __bp.sleep(330); __bp.up(4);          // about 1.3 beats at 240
    o.note = ev()[0];
    document.getElementById('bp-rec').click(); await __bp.sleep(30);
    document.getElementById('bp-clear').click(); await __bp.sleep(30); o.cleared = { n: E.model.pat.events.length, toast: __bp.toast(), off: document.getElementById('bp-clear').disabled };
    document.getElementById('bp-undo').click(); await __bp.sleep(30); o.uncleared = E.model.pat.events.length;
    App.emit('transport:claim', { owner: 'met' }); o.metClaim = E.state().running;     // the click is the Beat Pad's own click
    App.emit('transport:claim', { owner: 'jam' }); o.jamClaim = E.state().running;
    E.clearPattern(); E.setMode('drums'); E.setSetting('click', true);
    return o;
  });
  ok(rc2.noClick.met === false && rc2.noClick.recording && rc2.noClick.running, 'with "Click while recording" off the metronome only counts in, then is quiet while it records: ' + J(rc2.noClick));
  ok(rc2.note && rc2.note.mode === 'notes' && rc2.note.pad === 4 && rc2.note.len >= 1 && rc2.note.len <= 1.75, 'a recorded note keeps how long it was held (about 1.3 beats -> ' + (rc2.note && rc2.note.len) + ')');
  ok(rc2.cleared.n === 0 && rc2.cleared.off && /Loop cleared/.test(rc2.cleared.toast) && rc2.uncleared === 1, 'Clear empties the loop, Undo brings it back');
  ok(rc2.metClaim === true && rc2.jamClaim === false, 'another transport taking the beat (Jam) stops the Beat Pad; its own click does not: ' + J([rc2.metClaim, rc2.jamClaim]));

  // ==========================================================================
  console.log('# the loop editor: hits on the beat grid, as long as they were held');
  const le = await page.evaluate(async () => {
    const E = SLBeatEngine, o = {}, g = id => document.getElementById(id), frame = () => new Promise(r => requestAnimationFrame(() => r()));
    E.stop(); E.clearPattern(); E.setMode('drums'); E.setBank(0); E.setPatBars(1); E.setSetting('quant', '16');
    __bp.tap(1); await __bp.sleep(40); await frame();
    o.empty = { lanes: [...document.querySelectorAll('#bp-lanes .bp-lane')].map(l => l.dataset.lane), name: (document.querySelector('#bp-lanes .bp-lane-label') || {}).textContent, hint: g('bp-rollhint').textContent, ruler: document.querySelectorAll('#bp-ruler .bp-ruler-track i').length };
    const track = () => document.querySelector('#bp-lanes .bp-lane-track[data-lane="drums:0:1"]');
    const xAt = beat => { const r = track().getBoundingClientRect(); return r.left + r.width * beat / 4; };
    const yMid = () => { const r = track().getBoundingClientRect(); return r.top + r.height / 2; };
    const pe = (el, type, x) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: x, clientY: yMid() }));
    const u0 = E.state().undoLabel;
    // draw: press on beat 2 (b = 1), drag to b = 1.6: a hit 3 sixteenths long
    pe(track(), 'pointerdown', xAt(1.05)); pe(track(), 'pointermove', xAt(1.3)); pe(track(), 'pointermove', xAt(1.6)); pe(track(), 'pointerup', xAt(1.6));
    await frame();
    o.drawn = E.model.pat.events.map(e => [e.b, e.len, e.pad, e.mode, e.vel]);
    const note = () => document.querySelector('#bp-lanes .bp-note');
    o.block = note() ? { left: parseFloat(note().style.left), width: parseFloat(note().style.width) } : null;
    // move it a beat later (grab its middle)
    let r = note().getBoundingClientRect();
    pe(note(), 'pointerdown', r.left + 4); pe(track(), 'pointermove', r.left + 4 + (xAt(2) - xAt(1)) / 2); pe(track(), 'pointermove', r.left + 4 + (xAt(2) - xAt(1))); pe(track(), 'pointerup', r.left + 4 + (xAt(2) - xAt(1)));
    await frame(); o.moved = E.model.pat.events.map(e => [e.b, e.len]);
    // its right edge: half a beat longer
    r = note().getBoundingClientRect();
    pe(note(), 'pointerdown', r.right - 2); pe(track(), 'pointermove', r.right - 2 + (xAt(0.5) - xAt(0)) / 2); pe(track(), 'pointermove', r.right - 2 + (xAt(0.5) - xAt(0))); pe(track(), 'pointerup', r.right - 2 + (xAt(0.5) - xAt(0)));
    await frame(); o.longer = E.model.pat.events.map(e => [e.b, e.len]);
    // a tap on it takes it out; Undo brings it back (each gesture was one step)
    r = note().getBoundingClientRect();
    pe(note(), 'pointerdown', r.left + 6); pe(track(), 'pointerup', r.left + 6);
    await frame(); o.gone = { n: E.model.pat.events.length, blocks: document.querySelectorAll('#bp-lanes .bp-note').length };
    o.undo = [E.undo(), E.model.pat.events.length, E.undo(), JSON.stringify(E.model.pat.events.map(e => [e.b, e.len]))];
    // the snap chips are the recorder's quantize
    document.querySelector('#bp-snap [data-snap="32"]').click(); await frame();
    o.snap = { quant: E.model.set.quant, on: document.querySelector('#bp-snap .on').dataset.snap };
    E.setSetting('quant', '16');
    // the playhead runs with the loop
    E.toggle(); await __bp.untilBeat(1.2); await frame(); await frame();
    o.head = { on: g('bp-playhead').classList.contains('on'), pos: +g('bp-playhead').style.getPropertyValue('--bp-pos') };
    E.stop(); await frame(); await frame(); o.headOff = !g('bp-playhead').classList.contains('on');
    o.u0 = u0;
    E.clearPattern(); E.setPatBars(2);
    return o;
  });
  ok(le.empty.lanes.join() === 'drums:0:1' && le.empty.ruler === 4 && /Tap the row/.test(le.empty.hint), 'an empty loop shows one row, the pad played last, ready to draw in, under a ruler of 4 beats: ' + J(le.empty));
  ok(le.drawn.length === 1 && le.drawn[0][0] === 1 && Math.abs(le.drawn[0][1] - 0.75) < 1e-9 && le.drawn[0][2] === 1 && le.drawn[0][3] === 'drums' && le.block && Math.abs(le.block.left - 25) < 0.01 && Math.abs(le.block.width - 18.75) < 0.01,
    'press on a row and drag = a hit on the grid line, as long as the drag (beat 2, 3 sixteenths), drawn as a block that long: ' + J([le.drawn, le.block]));
  ok(J(le.moved) === '[[2,0.75]]', 'dragging a hit moves it on the grid (a beat later), its length kept: ' + J(le.moved));
  ok(J(le.longer) === '[[2,1.25]]', 'dragging its right edge makes it longer (half a beat): ' + J(le.longer));
  ok(le.gone.n === 0 && le.gone.blocks === 0 && le.undo[1] === 1 && le.undo[3] === '[[2,0.75]]', 'a tap on a hit takes it out; Undo brings it back, and each gesture is one undo step: ' + J(le.undo));
  ok(le.snap.quant === '32' && le.snap.on === '32', 'the Snap chips set the grid (the same setting the recorder quantizes to)');
  ok(le.head.on && le.head.pos > 0.2 && le.head.pos < 0.6 && le.headOff, 'the playhead runs over the loop while it plays and goes when it stops: ' + J(le.head));

  // ==========================================================================
  console.log('# scheduled sounds: stopped, taken over, in order');
  const vc = await page.evaluate(async wav => {
    const E = SLBeatEngine, o = {}, c = E.audio(), ear = __bp.listen();
    const ahead = (pad, min) => __bp.until(() => E._.voices().find(v => v.pad === pad && !v.fading && v.t0 > c.currentTime + min), 5000);
    const after = async ms => { await __bp.sleep(ms); return ear.take(); };      // the loudest sample since the last take()
    const kick = b => ({ b, pad: 1, bank: 0, mode: 'drums', vel: 110, len: 0.25 });
    E.setBank(0); E.setMode('drums'); E.setTempo(120); E.clearPattern();
    for (let i = 0; i < 20; i++) { o.rest = await after(150); if (o.rest < 0.002) break; }   // what was played before has rung out
    // 1. Stop a moment before a hit of the loop: that hit was already handed to the sound device (30 ms: the device
    //    takes its sound in chunks, so the last few milliseconds before a hit cannot be taken back)
    E.model.pat.events.push(kick(2));
    E.start({});
    let fut = await ahead(1, 0.05);
    ear.take();
    __bp.spinTo(fut.t0 - 0.03);
    o.stopLead = fut.t0 - c.currentTime;
    __bp.btn('dup');                                                   // D-pad up = stop
    o.stop = { running: E.state().running, fading: fut.fading === true, taken: !!(fut.note && fut.note.cancelled), heard: await after(350) };
    // 2. the same with View (everything silent)
    E.start({});
    fut = await ahead(1, 0.05);
    ear.take();
    __bp.spinTo(fut.t0 - 0.03);
    __bp.btn('view');
    o.panic = { running: E.state().running, lead: fut.t0 - c.currentTime, heard: await after(350) };
    // 3. a pad played by hand a moment before its own hit in the loop (30 ms: the same hit, played a little
    //    early): one kick, not two
    E.start({});
    fut = await ahead(1, 0.05);
    let n0 = E.log.length;
    ear.take();
    __bp.spinTo(fut.t0 - 0.03);
    o.over = { lead: fut.t0 - c.currentTime };
    __bp.tap(1, 100);
    Object.assign(o.over, { dropped: fut.killed === true && fut.note.cancelled === true, live: E.log.slice(n0).filter(x => x.src === 'live').length, loud: await after(200) });
    E.stop();
    // 3b. the same pad played by hand well before the loop's hit (a 16th at 150 BPM is 100 ms): two hits. The
    //     loop's hit still plays, and takes over from the hand's hit when its time comes.
    E.start({});
    fut = await ahead(1, 0.075);
    n0 = E.log.length;
    o.apart = { lead: fut.t0 - c.currentTime };
    __bp.tap(1, 100);
    const hand = E._.voices().find(v => v.pad === 1 && v !== fut && !v.killed && v.note && v.note.src === 'live');
    Object.assign(o.apart, { loopStays: fut.fading !== true && !fut.killed && !fut.note.cancelled, hand: !!hand, handGivesWay: !!hand && hand.fading === true && Math.abs(hand.fadeAt - fut.t0) < 0.001 });
    await __bp.until(() => c.currentTime > fut.t0 + 0.004, 2000);
    ear.take();
    o.apart.loopHeard = await after(60);
    o.apart.sounding = E._.voices().indexOf(fut) !== -1 && !fut.done;
    E.stop();
    // 4. the closed hat played just before an open hat of the loop: the open hat still plays (a choke cuts what sounds)
    E.clearPattern(); E.model.pat.events.push({ b: 2, pad: 10, bank: 0, mode: 'drums', vel: 110, len: 0.25 });
    E.start({});
    fut = await ahead(10, 0.05);
    __bp.tap(9, 100);
    o.choke = { openStays: fut.fading !== true, t0: fut.t0 };
    await __bp.until(() => c.currentTime > fut.t0 + 0.08, 2000);
    o.choke.sounding = E._.voices().indexOf(fut) !== -1 && !fut.done;
    E.stop();
    // 5. two hits of one pad a 32nd apart, stored in the order they were recorded (the later one first):
    //    both sound, the later one takes over from the earlier one
    E.clearPattern(); E.setTempo(240); E.model.pat.events.push(kick(0.125), kick(0));
    await __bp.until(() => E._.voices().filter(v => v.pad === 1).length === 0, 3000);
    E.start({});                                                        // both fall into the first stretch handed to the sound device
    const two = E._.voices().filter(v => v.pad === 1).sort((a, b) => a.t0 - b.t0);
    o.order = { n: two.length, gap: two.length === 2 ? two[1].t0 - two[0].t0 : null, first: two[0] && two[0].fading === true, second: two[1] && two[1].fading === true };
    await __bp.sleep(260);
    o.order.secondSounds = two.length === 2 && !two[1].done;
    E.stop(); E.clearPattern(); E.setTempo(120);
    // 6. a loop whose stop is asked for in the last moment of its round: the next round was already scheduled
    await E.assignFile(2, 5, __bp.file(wav.cut, 'Cut loop.wav'));
    E.setBank(2); await __bp.sleep(60);
    o.cut = Object.assign({}, E.model.slots['2:5']);
    E.renderAll();
    const R = E._.renders['2:5'] || {};
    o.cutPlan = { direct: R.direct, clickIn: R.clickIn };
    const n1 = E.log.length;
    __bp.tap(5);                                                        // the loop starts the beat
    const round2 = await __bp.until(() => E.log.slice(n1).find(x => x.type === 'clip' && x.pad === 5 && x.beat === 4 && x.when > c.currentTime + 0.05), 6000);
    __bp.spinTo(round2.when - 0.03);
    ear.take();
    __bp.tap(5);                                                        // press again: stop at the end of this bar, 30 ms away
    o.late = { stopB: (E._.clips['2:5'] || {}).stopB, lead: round2.when - c.currentTime };
    await __bp.sleep(400);
    o.late.heard = ear.take(); o.late.cancelled = round2.cancelled === true; o.late.clip = !!E._.clips['2:5'];
    E.stop();
    E.removeSlot(2, 5); E.setBank(0);
    // 7. notes: Stop a moment before a note of the loop, and a held note let go before its next repeat sounds.
    //    (The app's synth used to play such a note from full level, louder than a played one.)
    E.setMode('notes'); E.clearPattern();
    E.model.pat.events.push({ b: 2, pad: 4, bank: E.curBank(), mode: 'notes', vel: 100, len: 0.5 });
    for (let i = 0; i < 20; i++) { if (await after(150) < 0.002) break; }
    let n2 = E.log.length;
    E.start({});
    const noteAhead = await __bp.until(() => E.log.slice(n2).find(x => x.type === 'notes' && x.src === 'pattern' && x.when > c.currentTime + 0.05), 5000);
    __bp.spinTo(noteAhead.when - 0.03);
    ear.take();
    __bp.btn('dup');
    o.noteStop = { lead: noteAhead.when - c.currentTime, heard: await after(500) };
    E.clearPattern(); E.setSetting('rep', '16'); E.setRepeat(true);
    ear.take();
    __bp.hit(4, 30);                                                    // softly: a ghost note comes from full level, whatever the hit
    await __bp.sleep(320);                                              // a few repeats sound: this is how loud the pad plays
    n2 = E.log.length;
    const repAhead = await __bp.until(() => E.log.slice(n2).find(x => x.type === 'notes' && x.src === 'repeat' && x.when > c.currentTime + 0.02), 4000);
    o.rep = { ahead: !!repAhead, lead: repAhead ? repAhead.when - c.currentTime : 0, during: ear.take() };
    __bp.up(4);                                                         // let go: the repeat that was already scheduled must not sound
    o.rep.after = await after(600);
    // 8. two notes of one pitch on their way at the same time (a 32nd apart at 240 BPM is 31 ms, the loop hands
    //    its notes on 110 ms ahead): Stop takes both back
    E.setRepeat(false); E.setTempo(240); E.clearPattern();
    const same = b => ({ b, pad: 4, bank: E.curBank(), mode: 'notes', vel: 100, len: 0.1 });
    E.model.pat.events.push(same(0), same(0.125));
    for (let i = 0; i < 20; i++) { if (await after(150) < 0.002) break; }
    n2 = E.log.length;
    E.start({});                                                        // both fall into the first stretch that is handed on
    const pair = E.log.slice(n2).filter(x => x.type === 'notes' && x.src === 'pattern');
    ear.take();
    __bp.btn('dup');
    o.twoNotes = { n: pair.length, lead: pair.length ? pair[0].when - c.currentTime : 0, taken: pair.length === 2 && pair.every(x => x.cancelled === true), heard: await after(500) };
    // 9. and the pad let go while TWO of its repeats are on their way (32nds at 240 BPM): both are taken back
    E.clearPattern(); E.setSetting('rep', '32'); E.setRepeat(true);
    const syn = E._.synth(), cancel = syn.cancelScheduled; let back = 0;
    syn.cancelScheduled = function () { const k = cancel.apply(syn, arguments); back += k; return k; };
    __bp.hit(4, 30); await __bp.sleep(200);
    const onWay = await __bp.until(() => { const l = E.log.filter(x => x.type === 'notes' && x.src === 'repeat' && !x.cancelled && x.when > c.currentTime + 0.004); return l.length >= 2 ? l : null; }, 4000);
    back = 0;
    __bp.up(4);
    o.rep2 = { n: onWay ? onWay.length : 0, back, taken: onWay ? onWay.filter(x => x.cancelled === true).length : 0 };
    await __bp.sleep(250);
    syn.cancelScheduled = cancel;
    E.setRepeat(false); E.setSetting('rep', '16');
    // 10. every pad has its own voice channel in the app's synth, the loop's notes have theirs: a note that is let go
    //     (or taken back) is that pad's, never the same pitch played by the loop
    const on0 = syn.noteOn, off0 = syn.noteOff, chs = { on: [], off: [] };
    syn.noteOn = function (m, v, t, ch) { chs.on.push(ch); return on0.apply(syn, arguments); };
    syn.noteOff = function (m, t, ch) { chs.off.push(ch); return off0.apply(syn, arguments); };
    __bp.tap(4, 40);
    E.clearPattern(); E.model.pat.events.push(same(0));
    E.start({}); await __bp.sleep(30); E.stop();
    __bp.hit(1, 40, 'trigger'); __bp.up(1);
    o.chs = { on: chs.on.slice(), off: chs.off.slice() };
    syn.noteOn = on0; syn.noteOff = off0;
    E.clearPattern(); E.setMode('drums');
    // 11. a repeat that falls on the loop's own hit of the same pad stands in for it (one hit, not two). Letting the
    //     pad go just before it must not take the loop's hit away
    E.setTempo(120); E.setSetting('rep', '16'); E.setRepeat(true);
    E.model.pat.events.push(kick(2));
    for (let i = 0; i < 20; i++) { if (await after(150) < 0.002) break; }
    E.start({});
    await __bp.untilBeat(1.3);
    __bp.hit(1, 60);
    const stand = await __bp.until(() => E._.voices().find(v => v.pad === 1 && v.forLoop && !v.killed && v.t0 > c.currentTime + 0.012), 3000);
    o.stand = { found: !!stand, beat: stand ? +E._.beatAt(stand.t0).toFixed(3) : null, lead: stand ? stand.t0 - c.currentTime : 0,
      one: E._.voices().filter(v => v.pad === 1 && !v.killed && stand && Math.abs(v.t0 - stand.t0) < 0.001).length };
    __bp.up(1);
    if (stand) {
      o.stand.kept = !stand.killed && !stand.note.cancelled;
      await __bp.until(() => c.currentTime > stand.t0 + 0.004, 2000); ear.take();
      o.stand.heard = await after(60);
      o.stand.inLoop = E.model.pat.events.filter(e => e.pad === 1).map(e => e.b + ':' + e.vel).join();
    }
    E.stop(); E.setRepeat(false); E.clearPattern();
    // tidy up for what follows
    E.setTempo(240);
    ear.stop();
    return o;
  }, WAV);
  ok(vc.rest < 0.002 && vc.stopLead > 0.012 && vc.stopLead < 0.05 && !vc.stop.running && vc.stop.fading && vc.stop.taken && vc.stop.heard < 0.004,
    'D-pad up ' + Math.round(vc.stopLead * 1000) + ' ms before a hit of the loop: the hit was already scheduled, and it stays silent (loudest sample after the stop: ' + vc.stop.heard.toFixed(4) + ')');
  ok(!vc.panic.running && vc.panic.lead > 0.012 && vc.panic.heard < 0.004, 'the same with View, ' + Math.round(vc.panic.lead * 1000) + ' ms before the hit: nothing sounds after it (' + vc.panic.heard.toFixed(4) + ')');
  ok(vc.over.lead > 0.012 && vc.over.lead <= 0.0305 && vc.over.dropped && vc.over.live === 1 && vc.over.loud > 0.05,
    'a pad played by hand ' + Math.round(vc.over.lead * 1000) + ' ms before its own hit in the loop: it is that hit, played a little early. The loop\'s hit is dropped, one kick sounds, not two: ' + J(vc.over));
  ok(vc.apart.lead > 0.07 && vc.apart.loopStays && vc.apart.hand && vc.apart.handGivesWay && vc.apart.sounding && vc.apart.loopHeard > 0.05,
    'the same pad played ' + Math.round(vc.apart.lead * 1000) + ' ms before the loop\'s hit (fast hits between the loop\'s own): both sound, and the loop\'s hit takes over in its time: ' + J(vc.apart));
  ok(vc.choke.openStays && vc.choke.sounding, 'the closed hat played just before an open hat of the loop does not take that open hat away (a choke only cuts what sounds)');
  ok(vc.order.n === 2 && near(vc.order.gap, 0.03125, 0.002) && vc.order.first === true && vc.order.second === false && vc.order.secondSounds,
    'two hits of one pad a 32nd apart, recorded the later one first: both play, in time order, and the later one takes over: ' + J(vc.order));
  ok(vc.cut.sync === true && vc.cut.bars === 1 && vc.cutPlan.direct === true && vc.cutPlan.clickIn === true, 'a loop cut in the middle of a wave (its first sample is loud) is faded in for a millisecond: ' + J(vc.cutPlan));
  ok(vc.noteStop.lead > 0.012 && vc.noteStop.heard < 0.004, 'Stop ' + Math.round(vc.noteStop.lead * 1000) + ' ms before a note of the loop: the note stays silent (loudest sample: ' + vc.noteStop.heard.toFixed(4) + ')');
  ok(vc.rep.ahead && vc.rep.lead > 0.012 && vc.rep.during > 0.02 && vc.rep.after <= vc.rep.during * 1.15 + 0.01,
    'a note pad played softly and let go ' + Math.round(vc.rep.lead * 1000) + ' ms before its next repeat: no ghost note (loudest sample while held ' + vc.rep.during.toFixed(3) + ', after letting go ' + vc.rep.after.toFixed(3) + ')');
  ok(vc.twoNotes.n === 2 && vc.twoNotes.lead > 0.03 && vc.twoNotes.taken && vc.twoNotes.heard < 0.004,
    'two notes of one pitch on their way at once (a 32nd apart), Stop ' + Math.round(vc.twoNotes.lead * 1000) + ' ms before the first: both are taken back, nothing sounds (loudest sample: ' + vc.twoNotes.heard.toFixed(4) + ')');
  ok(vc.rep2.n >= 2 && vc.rep2.taken === vc.rep2.n && vc.rep2.back === vc.rep2.n,
    'a note pad let go while ' + vc.rep2.n + ' of its repeats are on their way (32nds): every one of them is taken back in the synth too: ' + J(vc.rep2));
  ok(J(vc.chs.on) === '[4,31,1]' && J(vc.chs.off) === '[4,31,1]', 'in the app\'s synth every pad plays on its own voice channel and the loop\'s notes on theirs: letting a pad go ends that pad\'s note, not the loop\'s same note: ' + J(vc.chs));
  ok(vc.stand.found && vc.stand.beat === 2 && vc.stand.one === 1 && vc.stand.lead > 0.012 && vc.stand.kept && vc.stand.heard > 0.05 && vc.stand.inLoop === '2:110',
    'a repeat that falls on the loop\'s own hit stands in for it (one hit, not two); the pad let go ' + Math.round(vc.stand.lead * 1000) + ' ms before it does not take the loop\'s hit away: ' + J(vc.stand));
  ok(vc.late.stopB === 4 && vc.late.lead > 0 && vc.late.lead < 0.05 && vc.late.cancelled && !vc.late.clip && vc.late.heard < 0.004,
    'a loop asked to stop ' + Math.round(vc.late.lead * 1000) + ' ms before the end of its round: the next round, already scheduled, never sounds (loudest sample: ' + vc.late.heard.toFixed(4) + ')');

  // ==========================================================================
  console.log('# note repeat');
  const nr = await page.evaluate(async () => {
    const E = SLBeatEngine, o = {}, c = E.audio(), g = id => document.getElementById(id), reps = pad => E.log.filter(x => x.src === 'repeat' && x.pad === pad && !x.cancelled);
    const gaps = l => l.slice(1).map((x, i) => x.when - l[i].when);
    E.setSetting('rep', '16');
    __bp.shift(() => __bp.btn('menu')); await __bp.sleep(40);          // View + Menu
    o.on = { repOn: E.model.set.repOn, btn: g('bp-rep').getAttribute('aria-pressed'), rate: g('bp-rep-rate').textContent, toast: __bp.toast(), bpm: App.store.get('met.bpm') };
    // held, the beat stopped: again and again, a sixteenth apart (62.5 ms at 240)
    E.log.length = 0;
    __bp.hit(7, 96); const t0 = E.log[0].when; await __bp.sleep(560); __bp.up(7);
    const r = reps(7); o.free = { n: r.length, first: r[0].when - t0, gaps: gaps(r), vel: r[0].vel, id: r[0].id };
    await __bp.sleep(200); o.after = reps(7).length - r.length;
    // RT: a deeper pull plays faster. LT: a deeper pull plays louder.
    E.log.length = 0;
    __bp.hit(9, 100, 'trigger'); await __bp.sleep(210); const nA = reps(9).length;
    App.emit('ctl:press', { pad: 9, amt: 0.6 }); await __bp.sleep(330); __bp.up(9);
    const r9 = reps(9); o.rt = { slow: gaps(r9.slice(0, nA)), fast: gaps(r9.slice(nA)) };
    E.log.length = 0;
    __bp.hit(1, 100, 'trigger'); App.emit('ctl:press', { pad: 1, amt: 1 }); await __bp.sleep(200); const nL = reps(1).length;
    App.emit('ctl:press', { pad: 1, amt: 0.1 }); await __bp.sleep(200); __bp.up(1);
    o.lt = { loud: reps(1).slice(0, nL).map(x => x.vel), soft: reps(1).slice(nL + 1).map(x => x.vel) };
    // triplets, picked in Setup
    SLBeatPad.openSetup(); await __bp.sleep(40);
    document.querySelector('#bp-su-rows [data-su="rep"][data-v="8t"]').click(); await __bp.sleep(30);
    o.setup = { rep: E.model.set.rep, rate: g('bp-rep-rate').textContent, on: document.querySelector('#bp-su-rows [data-su="rep"].on').dataset.v };
    SLBeatPad.closeSheet();
    E.log.length = 0;
    __bp.hit(3); await __bp.sleep(420); __bp.up(3);
    o.trip = gaps(reps(3));
    // with the beat running the repeats sit on the beat's own grid, and Record keeps them
    E.setSetting('rep', '16');
    E.log.length = 0;
    __bp.btn('ddown'); await __bp.untilBeat(0.3);
    __bp.hit(9, 80); await __bp.untilBeat(2.15);
    // let go a moment before the next repeat (on 2.25): it was already handed to the sound device
    const next = E._.voices().filter(v => v.pad === 9 && v.t0 > c.currentTime + 0.0005).pop();
    o.back = { lead: next ? next.t0 - c.currentTime : 0, beat: next ? +E._.beatAt(next.t0).toFixed(3) : null, inLoop: E.model.pat.events.some(e => e.pad === 9 && Math.abs(e.b - 2.25) < 1e-6) };
    __bp.up(9);
    Object.assign(o.back, { killed: !!next && next.killed === true, entry: E.log.filter(x => x.src === 'repeat' && x.pad === 9 && x.cancelled).map(x => +E._.beatAt(x.when).toFixed(3)), kept: E.model.pat.events.some(e => e.pad === 9 && Math.abs(e.b - 2.25) < 1e-6) });
    const rr = reps(9).map(x => E._.beatAt(x.when));
    o.grid = rr.map(b => +(b * 4).toFixed(3)); o.recorded = E.model.pat.events.filter(e => e.pad === 9).map(e => e.b);
    await __bp.sleep(120);
    o.back.later = reps(9).length - rr.length;
    __bp.btn('dup');
    g('bp-rep').click(); await __bp.sleep(30); o.off = { repOn: E.model.set.repOn, btn: g('bp-rep').getAttribute('aria-pressed') };
    E.log.length = 0; __bp.hit(7); await __bp.sleep(200); __bp.up(7); o.offReps = reps(7).length;
    E.undo();
    return o;
  });
  const mult = (gs, unit) => gs.length > 0 && gs.every(g => { const k = g / unit; return Math.round(k) >= 1 && Math.abs(k - Math.round(k)) < 0.03; });
  const mostly = (gs, unit) => gs.filter(g => near(g, unit, 0.002)).length >= Math.ceil(gs.length / 2);
  ok(nr.on.repOn && nr.on.btn === 'true' && nr.on.rate === '1/16' && /Repeat on, 1\/16/.test(nr.on.toast), 'View + Menu switches note repeat on (the tempo is not tapped by it: ' + nr.on.bpm + ')');
  ok(nr.on.bpm === 240, 'and Menu with View held is not a tempo tap');
  ok(nr.free.n >= 5 && near(nr.free.first, 0.0625, 0.002) && mult(nr.free.gaps, 0.0625) && mostly(nr.free.gaps, 0.0625) && nr.free.vel === 96 && nr.free.id === 'kit:snare' && nr.after === 0,
    'a held pad plays again every sixteenth, in time to the sample (62.5 ms at 240 BPM), and stops when let go: ' + nr.free.n + ' repeats, gaps ' + J(nr.free.gaps.map(g => +(g * 1000).toFixed(2))));
  ok(mult(nr.rt.slow, 0.0625) && mult(nr.rt.fast, 0.03125) && mostly(nr.rt.fast, 0.03125), 'on the RT pad a deeper pull plays faster (sixteenths, then thirty-seconds): ' + J([nr.rt.slow.map(g => +(g * 1000).toFixed(1)), nr.rt.fast.map(g => +(g * 1000).toFixed(1))]));
  ok(nr.lt.loud.length > 0 && nr.lt.loud.every(v => v === 127) && nr.lt.soft.length > 0 && nr.lt.soft.every(v => v === 38), 'on the LT pad a deeper pull plays louder: ' + J(nr.lt));
  ok(nr.setup.rep === '8t' && nr.setup.rate === '1/8T' && nr.setup.on === '8t' && mult(nr.trip, 60 / 240 / 3) && mostly(nr.trip, 60 / 240 / 3), 'Setup picks the speed, triplets too (1/8T = a third of a beat): ' + J(nr.trip.map(g => +(g * 1000).toFixed(2))));
  ok(nr.grid.length >= 4 && nr.grid.every(b => near(b, Math.round(b), 0.02)) && nr.recorded.length === nr.grid.length + 1 && nr.recorded.every(b => near(b * 4, Math.round(b * 4), 1e-6)),
    'while the beat runs the repeats sit on its sixteenths, and Record keeps each of them (and the first hit): ' + J([nr.grid, nr.recorded]));
  ok(nr.back.lead > 0.0005 && nr.back.beat === 2.25 && nr.back.inLoop && nr.back.killed && nr.back.entry.join() === '2.25' && !nr.back.kept && nr.back.later === 0,
    'the pad let go ' + Math.round(nr.back.lead * 1000) + ' ms before its next repeat: that repeat was already scheduled, and is taken back. It does not sound and is not kept in the loop: ' + J(nr.back));
  ok(!nr.off.repOn && nr.off.btn === 'false' && nr.offReps === 0, 'the Repeat button switches it off again: a held pad sounds once');

  // ==========================================================================
  console.log('# sticks and trackpads');
  const ex = await page.evaluate(async () => {
    const E = SLBeatEngine, o = {}, d = id => document.querySelector('.bp-dial[data-dial="' + id + '"]'), val = id => d(id).querySelector('.bp-dial-val').textContent, what = id => d(id).querySelector('.bp-dial-what').textContent;
    const dot = id => d(id).querySelector('.bp-dial-dot').style.transform, settle = () => __bp.sleep(60);
    __bp.hit(7); const v = E._.voices().filter(x => x.pad === 7 && !x.fading).pop();
    App.emit('ctl:stick', { side: 'l', x: 0.5, y: 0, touch: true }); await settle();
    o.bend = { x: E.expr().bend, val: val('ls'), what: what('ls'), dot: dot('ls'), on: d('ls').classList.contains('on'), detune: Math.round(v.src.detune.value) };
    __bp.up(7);
    E.setSetting('bend', 12); App.emit('ctl:stick', { side: 'l', x: 1, y: 0, touch: true }); await settle(); o.bend12 = val('ls'); E.setSetting('bend', 2);
    App.emit('ctl:stick', { side: 'l', x: 0, y: 0, touch: false }); await settle();
    o.rest = { x: E.expr().bend, val: val('ls'), on: d('ls').classList.contains('on') };
    App.emit('ctl:stick', { side: 'r', x: -0.5, y: 0, touch: true }); await settle(); o.wide = { x: E.expr().wide, val: val('rs'), what: what('rs') };
    App.emit('ctl:stick', { side: 'r', x: 0, y: 0.8, touch: true }); await settle(); o.vib = { v: E.expr().vib, val: val('rs'), what: what('rs') };
    App.emit('ctl:stick', { side: 'r', x: 0, y: 0, touch: false }); await settle(); o.vib0 = E.expr().vib;
    App.emit('ctl:touchpad', { side: 'l', x: 0, y: 1, p: 0, touch: true }); await settle();
    o.filter = { x: E.expr(), val: val('lp'), what: what('lp') };
    App.emit('ctl:touchpad', { side: 'l', x: 0, y: 0, p: 0, touch: false }); await settle(); o.open = { x: E.expr(), val: val('lp') };
    App.emit('ctl:touchpad', { side: 'r', x: 1, y: 0, p: 0.5, touch: true }); await settle(); o.room = { x: E.expr(), val: val('rp'), what: what('rp') };
    App.emit('ctl:touchpad', { side: 'r', x: 0, y: 0, p: 0, touch: false }); await settle(); o.dry = { x: E.expr(), val: val('rp') };
    // THE BEND AND SCALE LOCK (the app's rule: a bend lands on scale notes only and glides there).
    // The key is A minor pentatonic (A C D E G); the stick half way = one half step up.
    const stick = x => App.emit('ctl:stick', { side: 'l', x, y: 0, touch: x !== 0 }), rest = async () => { stick(0); await __bp.sleep(450); };
    const mode0 = E.model.mode;
    E.setMode('notes'); await settle();
    __bp.hit(4, 110); stick(0.5);                                            // lock off: A3 as played = A sharp
    o.free = await __bp.spectrum([57, 58, 60]); __bp.up(4); await rest();
    App.scaleLock.set(true); await settle();
    const asked = []; const sy = E._.synth(), pb = sy.pitchBend;
    sy.pitchBend = function (semis, ch, glide) { asked.push({ fn: typeof semis === 'function', ch, glide: glide || 0, at: typeof semis === 'function' ? [57, 60, 64].map(m => semis(m, 4)) : semis }); return pb.apply(sy, arguments); };
    __bp.hit(4, 110); stick(0.5);                                            // lock on: A sharp is not in the scale, the next note up is C
    o.locked = await __bp.spectrum([57, 58, 60]); o.asked1 = asked.slice(); asked.length = 0;
    stick(0.52); o.same = asked.slice(); asked.length = 0;                   // a small move: every note keeps its place
    __bp.up(4); await rest();
    E.setMode('chords'); await settle();
    __bp.hit(4, 110); o.chord = E.log[E.log.length - 1].midi.slice(); stick(0.5);   // A minor = A C E: each note to ITS next scale note
    o.chordLocked = await __bp.spectrum([57, 58, 60, 61, 62, 64, 65, 67]); o.asked2 = asked.slice();
    __bp.up(4); await rest();
    SLBeatPad.openSetup(); await settle(); o.noteOn = document.getElementById('bp-su-bend').textContent; SLBeatPad.closeSheet();
    // a drum is no note: its bend stays as played
    E.setMode('drums'); await settle();
    __bp.hit(7); const dv = E._.voices().filter(x => x.pad === 7 && !x.fading).pop(); stick(0.5); await settle(); o.drum = Math.round(dv.src.detune.value); __bp.up(7); await rest();
    sy.pitchBend = pb;
    App.scaleLock.set(false); await settle();
    SLBeatPad.openSetup(); await settle(); o.noteOff = document.getElementById('bp-su-bend').textContent; SLBeatPad.closeSheet();
    E.setMode(mode0); await settle();
    return o;
  });
  ok(ex.bend.x === 0.5 && ex.bend.val === '+1.0 st' && ex.bend.what === 'Bend' && ex.bend.on && /translate\(25/.test(ex.bend.dot) && near(ex.bend.detune, 100, 3) && ex.bend12 === '+12.0 st',
    'the left stick bends the pitch (half way = one half step, sounding pads follow; 12 with the Setup choice), and its readout moves live: ' + J(ex.bend));
  ok(ex.rest.x === 0 && ex.rest.val === 'rest' && !ex.rest.on, 'let go, the bend is back at rest');
  ok(ex.wide.x === -0.5 && ex.wide.val === '-6.0 st' && ex.wide.what === 'Wide bend' && near(ex.vib.v, 0.8, 1e-9) && ex.vib.what === 'Vibrato' && ex.vib.val === '80 %' && ex.vib0 === 0,
    'the right stick is the wide bend (an octave each way), pushed up it is vibrato: ' + J([ex.wide, ex.vib]));
  const loud = (db, i) => db[i] > -60, quiet = (db, i) => db[i] < -75;
  ok(loud(ex.free, 1) && quiet(ex.free, 0) && quiet(ex.free, 2), 'Scale Lock off: a note bent one half step sounds one half step up, as played (A to A sharp; dB at A, A sharp, C: ' + ex.free.join(' ') + ')');
  ok(loud(ex.locked, 2) && quiet(ex.locked, 0) && quiet(ex.locked, 1), 'Scale Lock on: the same bend glides past A sharp to C, the next note of the scale (dB at A, A sharp, C: ' + ex.locked.join(' ') + ')');
  const a1 = ex.asked1[ex.asked1.length - 1] || {};
  ok(ex.asked1.length > 0 && a1.fn && a1.ch === 0 && a1.glide > 0 && a1.at[0] === 3 && ex.same.every(q => q.fn && q.at[0] === 3),
    'under the lock every voice is asked for its own bend, with a glide; a stick that moves a little moves no note: ' + J([a1, ex.same.length]));
  const a2 = ex.asked2[ex.asked2.length - 1] || {};
  ok(J(ex.chord) === '[57,60,64]' && [2, 4, 7].every(i => loud(ex.chordLocked, i)) && [0, 1, 3, 5, 6].every(i => quiet(ex.chordLocked, i)) && J(a2.at) === '[3,2,3]',
    'a chord bent under the lock: each note goes to ITS next scale note (A C E becomes C D G, nothing outside the scale sounds): ' + J([ex.chordLocked, a2.at]));
  ok(near(ex.drum, 100, 3), 'a drum is no note: with Scale Lock on its bend is still as played (' + ex.drum + ' cents)');
  ok(/Scale Lock is on/.test(ex.noteOn) && !/Scale Lock/.test(ex.noteOff), 'Setup says so beside the bend range, only while Scale Lock is on: ' + J([ex.noteOn, ex.noteOff]));
  ok(near(ex.filter.x.cutoff, 0.56, 1e-9) && near(ex.filter.x.res, 0.8, 1e-9) && /Hz$/.test(ex.filter.val) && ex.filter.what === 'Filter' && ex.open.x.cutoff === 1 && ex.open.x.res === 0 && ex.open.val === 'open',
    'the left trackpad is the filter (across = cutoff, up = resonance), open again when the thumb lifts: ' + J([ex.filter.val, ex.open.val]));
  ok(ex.room.x.dly === 1 && ex.room.x.rev === 0.5 && ex.room.x.fb === 0.5 && ex.room.val === '50 · 100 %' && ex.dry.x.dly === 0 && ex.dry.x.rev === 0 && ex.dry.val === 'dry',
    'the right trackpad sends to the room and the echo (pressure = more echo), dry when the thumb lifts: ' + J([ex.room.val, ex.dry.val]));

  // ==========================================================================
  console.log('# Setup, help, and leaving the tab');
  await page.click('#bp-setup'); await page.waitForTimeout(350);
  const su = await page.evaluate(async () => {
    const E = SLBeatEngine, o = {}, rows = () => [...document.querySelectorAll('#bp-su-rows .bp-row b')].map(b => b.textContent);
    o.rows = rows(); o.sheet = SLBeatPad.state().sheet; o.focus = document.activeElement && document.activeElement.classList.contains('bp-sheet-card');
    o.noMidi = !document.getElementById('bp-su-midi') && !document.getElementById('bp-su-zones'); o.midiOn = !!document.getElementById('bp-su-midion');
    document.querySelector('#bp-su-rows [data-su="quant"][data-v="32"]').click(); o.quant = E.model.set.quant; E.setSetting('quant', '16');
    document.querySelector('#bp-su-rows [data-su="rumble"]').click(); o.rumble = E.model.set.rumble; document.querySelector('#bp-su-rows [data-su="rumble"]').click();
    document.querySelector('#bp-su-rows [data-su="voice"][data-v="pad"]').click(); o.voice = E.model.set.voice; E.setSetting('voice', 'keys');
    // the kit can always be put back
    E.removeSlot(0, 1); o.removed = !E.model.slots['0:1'];
    document.querySelector('#bp-su-rows [data-su="kit"]').click(); await __bp.sleep(40); o.kit = (E.model.slots['0:1'] || {}).id; o.stored = App.store.get('bp.set').quant;
    return o;
  });
  ok(su.sheet === 'setup' && su.focus && su.rows.indexOf('Record snaps to') !== -1 && su.rows.indexOf('Repeat speed') !== -1 && su.rows.indexOf('Loops start on') !== -1 && su.rows.indexOf('Rumble') !== -1,
    'Setup is a bottom sheet of chips and switches: ' + su.rows.join(', '));
  ok(su.noMidi && su.midiOn, 'with no MIDI gear connected there is no MIDI output row and no LUMI zones row, only one way to connect MIDI');
  ok(su.quant === '32' && su.rumble === false && su.voice === 'pad' && su.removed && su.kit === 'kit:kick', 'its chips and switches set what they say; Reset the kit puts the app\'s drum kit back on bank A');
  await page.keyboard.press('Escape'); await page.waitForTimeout(60);
  ok(await page.evaluate(() => SLBeatPad.state().sheet === null && !document.getElementById('ctx-btn').disabled), 'Esc closes the sheet');
  // the key title is a door to the one key menu; the help tour
  await page.click('#bp-key'); await page.waitForTimeout(120);
  const door = await page.evaluate(() => { const o = { open: App.ctx() }; App.ctx(false); return o; });
  ok(door.open, 'the key on the tab opens THE key menu of the app');
  await page.click('#help-btn'); await page.waitForTimeout(150);
  const tour = await page.evaluate(() => { const o = { title: (document.querySelector('#hp-ov .hp-t') || {}).textContent, steps: (document.querySelector('#hp-ov .muted') || {}).textContent, n: (Help.TOURS.beatpad || []).length,
    sels: (Help.TOURS.beatpad || []).filter(s => s.sel && !document.querySelector(s.sel)).map(s => s.sel) }; Help.close(); return o; });
  ok(tour.title === 'Beat Pad' && tour.steps === '1 of ' + tour.n && tour.n >= 4 && tour.sels.length === 0, 'the ? button explains the tab, step by step (' + tour.n + ' steps, every one points at something that is there)');

  const lv = await page.evaluate(async () => {
    const E = SLBeatEngine, o = {}, calls = () => window.__ctl.filter(c => c[0] === 'quiet' || c[0] === 'connect' || c[0] === 'disconnect').map(c => c.join(':'));
    __bp.tap(5);                                           // something sounding, the beat running
    E.setBank(1); __bp.tap(5); await __bp.sleep(120); E.setBank(0);
    o.before = { running: E.state().running };
    window.__ctl.length = 0;
    App.switchTo('deck'); await __bp.sleep(1500);
    o.left = { running: E.state().running, voices: E._.voices().filter(v => !v.fading).length, early: calls(), expr: E.expr() };
    App.emit('ctl:pad', { pad: 1, on: true, vel: 100, src: 'button' }); o.deaf = Object.keys(E.held).length;   // the controller plays nothing on another tab
    App.emit('ctl:pad', { pad: 1, on: false, vel: 100, src: 'button' });
    App.switchTo('beatpad'); await __bp.sleep(2200);
    o.backSoon = calls();                                  // came back within 3 s: Steam never got it back
    window.__ctl.length = 0;
    App.switchTo('deck'); await __bp.sleep(3300);
    o.gone = calls();
    App.switchTo('beatpad'); await __bp.sleep(80);
    window.__ctl.length = 0;
    // the app goes to the background
    __bp.tap(5); E.setBank(1); __bp.tap(5); E.setBank(0);
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
    o.hiddenStop = E.state().running;
    await __bp.sleep(3300);
    o.hidden = calls();
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange')); await __bp.sleep(60);
    o.shownAgain = calls();
    return o;
  });
  ok(lv.before.running && !lv.left.running && lv.left.voices === 0 && lv.deaf === 0, 'leaving the tab stops the beat and every sound, and the controller plays nothing from another tab: ' + J(lv.left.voices));
  ok(lv.left.early.length === 0 && lv.backSoon.join() === 'connect:false,quiet:true', 'back within 3 seconds: Steam was never handed the controller back (' + J(lv.backSoon) + ')');
  ok(lv.gone.join() === 'quiet:false', '3 seconds after leaving the tab Steam gets the controller back (quiet off), and the link is not closed: ' + J(lv.gone));
  ok(lv.hiddenStop === false && lv.hidden.join() === '' && lv.shownAgain.join() === 'quiet:true', 'the app hidden (minimized or covered): the beat stops, but Steam is NOT handed the controller back; back in front it only says quiet on again (the link sends nothing it already said): ' + J([lv.hidden, lv.shownAgain]));

  // Disconnect in Setup forgets the wish; a reload then connects nothing
  const un = await page.evaluate(async () => {
    const o = {};
    SLBeatPad.openSetup(); await __bp.sleep(40); window.__ctl.length = 0;
    document.querySelector('#bp-su-rows [data-su="unlink"]').click(); await __bp.sleep(60);
    o.calls = window.__ctl.map(c => c[0]); o.wanted = App.store.get('bp.linkWanted'); o.card = __bp.shown(document.getElementById('bp-connect')); o.btn = document.getElementById('bp-connect-btn').textContent;
    SLBeatPad.closeSheet(); SLBeatEngine._.flush();
    return o;
  });
  ok(un.calls.join() === 'disconnect' && un.wanted === false && un.card && un.btn === 'Connect', 'Disconnect in Setup closes the link and forgets the wish: the Connect card is back: ' + J(un));
  await page.reload(); await page.waitForFunction(() => window.App && App.active === 'beatpad'); await page.waitForTimeout(400);
  ok(await page.evaluate(() => window.__ctl.length) === 0, 'and after a reload the tab asks the link for nothing until Connect is pressed again');
  ok(A.errs.length === 0, 'no page errors' + (A.errs.length ? ': ' + A.errs.join(' | ') : ''));
  await A.ctx.close();

  // ==========================================================================
  console.log('# a LUMI: its white keys are extra pads, and it is never sent anything');
  {
    const { ctx, page, errs } = await boot(browser, { midi: true, seed: { 'midi.wanted': true, 'lights.on': false } });
    await page.waitForFunction(() => App.midi && App.midi.ready);
    await openTab(page); await wake(page);
    await page.waitForTimeout(400);                                        // whatever the app itself tells its ports at the start
    await page.evaluate(() => App.rig.settled());                         // (the synth has answered "who are you?": the MIDI page takes its profile then, and that ends its notes)
    const lu = await page.evaluate(async () => {
      const E = SLBeatEngine, o = {}, g = id => document.getElementById(id), last = () => E.log[E.log.length - 1], lumi = () => window.__sent['out-lumi'].length, synth = () => window.__sent['out-synth'];
      window.__link(true, 'usb'); await __bp.sleep(60);
      const lumi0 = lumi();
      o.zones = { shown: __bp.shown(g('bp-zones')), n: document.querySelectorAll('#bp-zonerow .bp-pad').length, names: [...document.querySelectorAll('#bp-zonerow .bp-pad-name')].map(x => x.textContent) };
      const zone = n => { const n0 = E.log.length; window.__key(n, true, 90); const r = E.log.length > n0 ? last().pad : 0; window.__key(n, false); return r; };
      o.map4 = [48, 50, 52, 53, 55, 57, 59, 60, 62, 64, 65, 67, 69, 71].map(zone);
      o.black = [49, 51, 54, 56, 58, 61].map(zone);
      window.__key(48, true, 77); o.down = { pad: last().pad, id: last().id, vel: last().vel, cls: __bp.pad(13).classList.contains('down'), held: !!E.held[13] };
      window.__key(48, false); o.upOk = !__bp.pad(13).classList.contains('down') && !E.held[13];
      o.octave = [84, 95].map(zone);                                        // its octave buttons moved it up: still the same zones
      zone(48);
      E.setSetting('zones', 6); await __bp.sleep(80);
      o.six = { n: document.querySelectorAll('#bp-zonerow .bp-pad').length, map: [48, 53, 57, 60, 65, 71].map(zone) };
      E.setSetting('zones', 4); await __bp.sleep(60);
      // Setup: the zones row is there, and the LUMI is not offered as an output
      SLBeatPad.openSetup(); await __bp.sleep(40);
      o.setup = { zones: !!g('bp-su-zones'), outs: [...document.querySelectorAll('#bp-su-midi .bp-chip')].map(c => c.textContent), ports: E.midiPorts().map(p => p.name) };
      o.refused = { ok: E.setMidiOut('out-lumi'), out: E.model.midi.out };
      // drums stay in the app unless asked; notes go out once an output is picked
      const s0 = synth().length;
      __bp.tap(1); await __bp.sleep(90); o.drumsOff = synth().length - s0;
      [...document.querySelectorAll('#bp-su-midi .bp-chip')].find(c => c.textContent === 'MODX-1').click(); await __bp.sleep(40);
      o.picked = { out: E.model.midi.out, name: E.model.midi.name, rows: [...document.querySelectorAll('#bp-su-rows .bp-row b')].map(b => b.textContent).filter(t => /^Send (notes|drum)|^Keep/.test(t)), drums: E.model.midi.drums, notes: E.model.midi.notes };
      SLBeatPad.closeSheet();
      __bp.tap(1); await __bp.sleep(90); o.drumsStill = synth().length - s0;
      E.setMode('notes');
      const voice = []; const real = DAW.createSynth; DAW.createSynth = function () { const s = real.apply(this, arguments), on = s.noteOn; s.noteOn = function (m) { voice.push(m); return on.apply(s, arguments); }; return s; };
      let n = synth().length;
      __bp.hit(4, 99); o.noteOn = synth().slice(n); n = synth().length; __bp.up(4); o.noteOff = synth().slice(n); o.inApp = voice.length;
      E.setMidiOpt('both', true); __bp.tap(4); o.both = voice.length; E.setMidiOpt('both', false);
      n = synth().length;
      __bp.hit(4); App.emit('ctl:stick', { side: 'l', x: 1, y: 0, touch: true }); App.emit('ctl:stick', { side: 'l', x: 0, y: 0, touch: false }); __bp.up(4);
      o.bend = synth().slice(n).filter(b => (b[0] & 0xf0) === 0xe0);
      // Scale Lock on: the cable's one bend lands on the scale too. It works on the note pad played last
      // and stays inside the synth's +/-2. (Until now the app's output guard threw such a bend away.)
      await __bp.sleep(60); App.scaleLock.set(true); await __bp.sleep(60);
      n = synth().length;
      __bp.hit(3);                                                          // C4. The stick half way = C sharp: not in the scale, D is (+2)
      App.emit('ctl:stick', { side: 'l', x: 0.5, y: 0, touch: true });
      await __bp.sleep(320);
      o.lockBend = synth().slice(n).filter(b => (b[0] & 0xf0) === 0xe0).map(b => (b[2] << 7) | b[1]);
      n = synth().length;
      __bp.hit(1);                                                          // E4: its next scale note (G, +3) is out of the synth's reach
      o.lockNext = synth().slice(n);
      __bp.up(1); __bp.up(3);
      App.emit('ctl:stick', { side: 'l', x: 0, y: 0, touch: false }); await __bp.sleep(200);
      App.scaleLock.set(false); await __bp.sleep(60);
      n = synth().length;
      __bp.hit(3); App.emit('ctl:stick', { side: 'l', x: 0.5, y: 0, touch: true }); await __bp.sleep(60);
      o.freeBend = synth().slice(n).filter(b => (b[0] & 0xf0) === 0xe0).map(b => (b[2] << 7) | b[1]);
      App.emit('ctl:stick', { side: 'l', x: 0, y: 0, touch: false }); __bp.up(3); await __bp.sleep(60);
      E.setMode('drums'); E.setMidiOpt('drums', true);
      n = synth().length; __bp.tap(1, 101); await __bp.sleep(120); o.drumOut = synth().slice(n);
      // Stop a moment before a note of the loop: its note-on waits in a timer and must not go out after the Stop
      E.setMode('notes'); E.setMidiOpt('drums', false); E.clearPattern(); E.setTempo(120);
      document.querySelector('#bp-patbars [data-patbars="1"]').click();
      E.model.pat.events.push({ b: 2, pad: 4, bank: E.curBank(), mode: 'notes', vel: 100, len: 0.5 });
      n = synth().length; const nl = E.log.length, ac = E.audio();
      E.start({});
      const ahead = await __bp.until(() => E.log.slice(nl).find(x => x.type === 'notes' && x.src === 'pattern' && x.when > ac.currentTime + 0.05), 5000);
      __bp.btn('dup');
      await __bp.sleep(400);
      o.stopNote = { ahead: !!ahead, sent: synth().slice(n) };
      // and when it is left to play, the note goes out and is ended
      n = synth().length;
      E.start({}); await __bp.untilBeat(3.4); E.stop(); await __bp.sleep(80);
      o.playNote = synth().slice(n);
      // a note pad with repeat on, let go a moment before its next repeat: that note-on is not sent either
      E.clearPattern(); E.setSetting('rep', '16'); E.setRepeat(true);
      n = synth().length; const r0 = E.log.length;
      __bp.hit(4, 90); await __bp.sleep(300);
      const r1 = E.log.length;
      const repAhead = await __bp.until(() => E.log.slice(r1).find(x => x.type === 'notes' && x.src === 'repeat' && x.when > ac.currentTime + 0.02), 4000);
      __bp.up(4); await __bp.sleep(300);
      const rs = synth().slice(n); let open = 0; rs.forEach(b => { if (b[0] === 144) open++; else if (b[0] === 128) open--; });
      o.repNote = { taken: !!repAhead && repAhead.cancelled === true, ons: rs.filter(b => b[0] === 144).length, offs: rs.filter(b => b[0] === 128).length, open, lastOff: rs.length > 0 && rs[rs.length - 1][0] === 128,
        played: E.log.slice(r0).filter(x => x.type === 'notes' && !x.cancelled).length };
      E.setRepeat(false);
      E.clearPattern(); E.setTempo(240);
      // a note held when the output is switched off is ended on the cable
      E.setMode('notes'); __bp.hit(3); n = synth().length; E.setMidiOut(''); o.offEnds = synth().slice(n); __bp.up(3);
      o.after = { out: E.model.midi.out, more: synth().length };
      __bp.tap(4); await __bp.sleep(60); o.silentAfter = synth().length - o.after.more;
      E.setMode('drums');
      o.lumiBytes = lumi() - lumi0; o.lumiTotal = lumi();
      DAW.createSynth = real;
      return o;
    });
    ok(lu.zones.shown && lu.zones.n === 4 && lu.zones.names.join() === 'Sub kick,Cowbell,Clave,Conga', 'a LUMI is connected: four zones appear by themselves under the pads, with four more kit sounds: ' + lu.zones.names.join(', '));
    ok(lu.map4.join() === '13,13,13,13,14,14,14,15,15,15,15,16,16,16', 'its fourteen white keys play the four zones, left to right: ' + lu.map4.join(' '));
    ok(lu.black.every(z => z === 0), 'its black keys do nothing');
    ok(lu.down.pad === 13 && lu.down.id === 'kit:sub' && lu.down.vel === 77 && lu.down.cls && lu.down.held && lu.upOk, 'a zone plays as hard as the key was struck, and its pad on the screen goes down and up: ' + J(lu.down));
    ok(lu.octave.join() === '15,16', 'after the LUMI\'s octave buttons the same keys are the same zones: ' + lu.octave.join());
    ok(lu.six.n === 6 && lu.six.map.join() === '13,14,15,16,17,18', 'Setup can split the keys into six zones: ' + lu.six.map.join(' '));
    ok(lu.setup.zones && lu.setup.outs.join('|') === 'Off|MODX-1' && lu.setup.ports.join() === 'MODX-1' && lu.refused.ok === false && lu.refused.out === '',
      'the MIDI output row lists the synth and never the LUMI; the LUMI is refused as an output even when asked by its id: ' + J([lu.setup.outs, lu.refused]));
    ok(lu.drumsOff === 0 && lu.picked.out === 'out-synth' && lu.picked.name === 'MODX-1' && lu.picked.notes === true && lu.picked.drums === false && lu.picked.rows.join('|') === 'Send notes and chords|Send drum hits|Keep the sound in soundLAB too' && lu.drumsStill === 0,
      'MIDI out is off until an output is picked; then notes go out and drums still stay in the app (off by default): ' + J(lu.picked));
    ok(J(lu.noteOn) === '[[144,57,99]]' && J(lu.noteOff) === '[[128,57,0]]' && lu.inApp === 0 && lu.both === 1, 'a note pad sends note on and note off to the synth and is silent in the app, unless "Keep the sound in soundLAB too" is on: ' + J([lu.noteOn, lu.noteOff, lu.inApp, lu.both]));
    ok(J(lu.bend) === '[[224,127,127],[224,0,64]]', 'the stick sends pitch bend, and centres it again: ' + J(lu.bend));
    const lb = lu.lockBend, rising = lb.every((v, i) => i === 0 || v >= lb[i - 1]);
    ok(lb.length >= 3 && rising && lb[0] > 8192 && lb[lb.length - 1] === 16383 && J(lu.freeBend) === '[12288]',
      'Scale Lock on: a bend of one half step on C goes out as a glide to D, the next scale note (' + lb.length + ' steps, ends on ' + lb[lb.length - 1] + '); lock off it is the half step as played: ' + J([lb.slice(0, 3), lu.freeBend]));
    ok(J(lu.lockNext) === '[[224,0,64],[144,64,100]]', 'the next note pad takes the bend over before it sounds (E has no scale note inside the synth\'s range: no bend): ' + J(lu.lockNext));
    ok(J(lu.drumOut) === '[[153,36,101],[137,36,0]]', 'with "Send drum hits" on a kick goes out on channel 10 as note 36: ' + J(lu.drumOut));
    ok(lu.stopNote.ahead && lu.stopNote.sent.length === 0, 'Stop a moment before a note of the loop: its note-on is not sent after the Stop, nothing hangs on the synth: ' + J(lu.stopNote.sent));
    ok(J(lu.playNote) === '[[144,57,100],[128,57,0]]', 'left to play, the loop\'s note goes out and is ended: ' + J(lu.playNote));
    ok(lu.repNote.taken && lu.repNote.ons >= 2 && lu.repNote.ons === lu.repNote.played && lu.repNote.offs === lu.repNote.ons && lu.repNote.open === 0 && lu.repNote.lastOff,
      'a note pad with repeat on, let go just before its next repeat: that note is not sent, every note sent is ended: ' + J(lu.repNote));
    ok(J(lu.offEnds) === '[[128,60,0]]' && lu.after.out === '' && lu.silentAfter === 0, 'switching the output off ends the held note on the cable and sends nothing more: ' + J(lu.offEnds));
    ok(lu.lumiBytes === 0, 'in all of this NOTHING was sent to the LUMI: no lights, no notes, no painter (' + lu.lumiBytes + ' messages; ' + lu.lumiTotal + ' from the app before the Beat Pad was used)');
    ok(errs.length === 0, 'no page errors with MIDI gear' + (errs.length ? ': ' + errs.join(' | ') : ''));
    await ctx.close();
  }

  // ==========================================================================
  console.log('# a phone');
  {
    const { ctx, page, errs } = await boot(browser, { viewport: { width: 390, height: 844 }, touch: true });
    await page.evaluate(() => App.switchTo('beatpad')); await page.waitForFunction(() => App.active === 'beatpad');
    await page.evaluate(() => SLBeatEngine.show()); await page.waitForTimeout(250);
    const ph = await page.evaluate(() => {
      const r = el => el.getBoundingClientRect(), bar = r(document.getElementById('tabbar-m')), pads = [...document.querySelectorAll('#bp-grid .bp-pad')].map(r);
      return { over: document.documentElement.scrollWidth > innerWidth, tabs: document.querySelectorAll('#tabbar-m .tabbar-btn').length, small: pads.filter(b => b.width < 44 || b.height < 44).length,
        fits: Math.max(...pads.map(b => b.bottom)) <= bar.top + 1, btns: [...document.querySelectorAll('.bp-tbtn, .bp-mode, .bp-bank, #bp-tap, #bp-key')].filter(b => r(b).height < 44 || r(b).width < 44).map(b => b.id || b.className),
        labels: [...document.querySelectorAll('.bp-tbtn')].every(b => (b.textContent || '').trim().length > 0 || b.getAttribute('aria-label')) };
    });
    ok(!ph.over && ph.tabs === 6, '390 px wide: no sideways scroll, the six sections along the bottom');
    ok(ph.small === 0 && ph.btns.length === 0 && ph.labels, 'every pad and every button is at least 44 px, a finger wide: ' + J(ph.btns));
    ok(ph.fits, 'all twelve pads are on the first screen, above the bottom bar');
    await wake(page);
    const pd = await centre(page, '#bp-grid .bp-pad[data-pad="7"]');
    await page.touchscreen.tap(pd.x, pd.y); await page.waitForTimeout(80);
    const tp = await page.evaluate(() => ({ e: SLBeatEngine.log[SLBeatEngine.log.length - 1], sel: __bp.pad(7).classList.contains('sel'), held: Object.keys(SLBeatEngine.held).length }));
    ok(tp.e && tp.e.pad === 7 && tp.sel && tp.held === 0, 'a tap with a finger plays the pad and selects it: ' + J(tp.e && tp.e.id));
    await page.evaluate(async () => { SLBeatPad.openEditor(0, 7); await __bp.sleep(350); });
    const sh = await page.evaluate(() => { const c = document.querySelector('#bp-ed .bp-sheet-card').getBoundingClientRect(), w = document.getElementById('bp-wave').getBoundingClientRect();
      return { bottom: Math.round(innerHeight - c.bottom), full: c.width >= innerWidth - 2, top: c.top >= 0, wave: Math.round(w.width), over: document.documentElement.scrollWidth > innerWidth }; });
    ok(sh.bottom <= 1 && sh.full && sh.top && sh.wave >= 320 && !sh.over, 'the editor is a sheet from the bottom edge, as wide as the phone: ' + J(sh));
    ok(errs.length === 0, 'no page errors on a phone' + (errs.length ? ': ' + errs.join(' | ') : ''));
    await ctx.close();
  }

  // ==========================================================================
  console.log('# a browser that keeps sound locked until the page is clicked');
  {
    // Chrome starts no sound before a click or a key, and a controller button is neither. Stand-in: the sound
    // device is made suspended and its resume() does nothing until a pointer went down on the page.
    const lockedDevice = () => {
      const Real = window.AudioContext; window.__gate = false;
      window.AudioContext = function (o) { const c = new Real(o), resume = c.resume.bind(c); c.resume = () => window.__gate ? resume() : Promise.resolve(); c.suspend(); window.__ac = c; return c; };
      window.AudioContext.prototype = Real.prototype;
      document.addEventListener('pointerdown', () => { window.__gate = true; }, true);
    };
    const { ctx, page, errs } = await boot(browser, { init: lockedDevice, seed: { 'app.lastTab.gear': 'beatpad' } });
    await page.waitForFunction(() => App.active === 'beatpad');
    await page.evaluate(() => SLBeatEngine.show());
    const lk = await page.evaluate(async () => {
      const E = SLBeatEngine, o = {}, note = () => { const l = document.getElementById('bp-locked'); return __bp.shown(l) ? l.textContent : null; };
      const snap = () => ({ dev: window.__ac ? window.__ac.state : null, locked: E.state().locked, log: E.log.length, voices: E._.voices().length, note: note(), running: E.state().running });
      o.boot = { tab: App.active, dev: window.__ac ? window.__ac.state : null, note: note() };
      __bp.tap(1); o.first = snap();                                  // the first hit is given the benefit of the doubt (a slow device)
      o.noteAfter = (await __bp.until(() => note(), 2500)) || null;
      await __bp.sleep(1300);                                         // still locked a second later
      o.swept = snap();
      for (let i = 2; i <= 7; i++) { __bp.tap(i); await __bp.sleep(40); }
      __bp.btn('dup'); await __bp.sleep(60);                          // Play on the controller
      __bp.btn('ddown'); await __bp.sleep(60);                        // Record on the controller
      o.dropped = snap();
      return o;
    });
    ok(lk.boot.tab === 'beatpad' && lk.boot.dev === null && lk.boot.note === null, 'Gear reopened on the Beat Pad: no sound device is made before a pad is played, and no note is shown: ' + J(lk.boot));
    ok(lk.first.dev === 'suspended' && lk.first.log === 1 && /Click or tap this page once to turn on sound/.test(lk.noteAfter || ''),
      'a pad played from the controller while the browser keeps sound locked: one line says to click the page once: ' + J([lk.first.dev, lk.noteAfter]));
    ok(lk.swept.voices === 0 && lk.dropped.log === lk.first.log && lk.dropped.voices === 0 && !lk.dropped.running && lk.dropped.locked,
      'hits played into the locked device are not kept (they would all sound at once on the click), and Play and Record wait too: ' + J([lk.swept, lk.dropped]));
    await page.mouse.click(700, 150);                                 // the one click
    await page.waitForFunction(() => window.__ac && window.__ac.state === 'running', null, { timeout: 5000 });
    const ul = await page.evaluate(async () => {
      const E = SLBeatEngine, o = {}, l = document.getElementById('bp-locked');
      o.noteGone = !!(await __bp.until(() => !__bp.shown(l), 2000));
      o.before = { voices: E._.voices().length, log: E.log.length };
      __bp.tap(7, 100); const e = E.log[E.log.length - 1];
      o.hit = { id: e && e.id, late: e ? e.when - E.audio().currentTime : null, locked: E.state().locked };
      __bp.btn('dup'); await __bp.sleep(60); o.running = E.state().running; __bp.btn('dup');
      return o;
    });
    ok(ul.noteGone && ul.before.voices === 0 && ul.before.log === lk.first.log, 'after one click on the page the note goes, and nothing that was played before sounds late: ' + J(ul.before));
    ok(ul.hit.id === 'kit:snare' && ul.hit.late !== null && Math.abs(ul.hit.late) < 0.02 && !ul.hit.locked && ul.running, 'from then on a pad sounds at once and Play starts the beat: ' + J(ul.hit));
    ok(errs.length === 0, 'no page errors with a locked sound device' + (errs.length ? ': ' + errs.join(' | ') : ''));
    await ctx.close();
  }

  // ==========================================================================
  console.log('# the real Controller Link module (js/controllerlink.js), fed helper frames');
  {
    const { ctx, page, errs } = await boot(browser, { stub: false, seed: { 'bp.linkWanted': true } });
    const has = await page.evaluate(() => !!(window.SLControllerLink && SLControllerLink.simulate && App.controllerLink));
    ok(has, 'Gear loads the real module and its test hook');
    if (has) {
      const boot1 = await page.evaluate(() => ({ st: App.controllerLink.state(), sent: SLControllerLink.sent().length }));
      ok(!boot1.st.linked && !boot1.st.wanted && boot1.sent === 0, 'it does nothing at boot, although Connect was pressed in an earlier visit: ' + J([boot1.st.linked, boot1.st.wanted]));
      await page.evaluate(() => SLControllerLink.simulate({ t: 'hello', v: 1, conn: 'usb' }));     // the helper stands in: no socket is opened
      await openTab(page); await wake(page);
      const rl2 = await page.evaluate(async () => {
        const E = SLBeatEngine, o = {}, g = id => document.getElementById(id), B = SLControllerLink.BIT;
        let ts = 1000; const frame = (b, more) => SLControllerLink.simulate(Object.assign({ t: 'state', b, lt: 0, rt: 0, lx: 0, ly: 0, rx: 0, ry: 0, lpx: 0, lpy: 0, rpx: 0, rpy: 0, lpp: 0, rpp: 0, ts: (ts += 20) }, more || {}));
        await __bp.sleep(80);
        o.shown = { ctl: __bp.shown(g('bp-ctl')), connect: __bp.shown(g('bp-connect')), conn: g('bp-ctl-conn').textContent, wanted: App.controllerLink.state().wanted };
        o.quiet = SLControllerLink.sent().filter(e => e.m.t === 'quiet').map(e => e.m.on);
        frame(0);
        const n0 = E.log.length;
        frame(1 << B.X); o.x = { n: E.log.length - n0, e: E.log[E.log.length - 1], down: __bp.pad(5).classList.contains('down') };
        frame(0); o.xUp = !__bp.pad(5).classList.contains('down') && !E.held[5];
        await __bp.sleep(60);
        o.rumble = SLControllerLink.sent().filter(e => e.m.t === 'rumble').map(e => e.m.side);
        frame(1 << B.DRIGHT); frame(0); o.bank = E.curBank();
        frame(1 << B.DLEFT); frame(0);
        frame(1 << B.VIEW); frame((1 << B.VIEW) | (1 << B.Y)); frame(1 << B.VIEW); frame(0); o.mode = E.model.mode;
        frame(1 << B.VIEW); frame((1 << B.VIEW) | (1 << B.X)); frame(1 << B.VIEW); frame(0); o.modeBack = E.model.mode;
        // a trigger pulled fast and deep is a hard hit on its pad
        const n1 = E.log.length;
        frame(0, { rt: 3000 }); frame(0, { rt: 32000 }); await __bp.sleep(40);
        o.rt = { n: E.log.length - n1, e: E.log[E.log.length - 1] };
        frame(0, { rt: 0 }); o.rtUp = !E.held[9];
        o.last = App.controllerLink.state().last;
        return o;
      });
      ok(rl2.shown.ctl && !rl2.shown.connect && rl2.shown.conn === 'USB cable' && rl2.shown.wanted === true && rl2.quiet.join() === 'true', 'the tab shown: it connects silently and asks Steam to let go (quiet on), once: ' + J([rl2.shown, rl2.quiet]));
      ok(rl2.x.n === 1 && rl2.x.e.pad === 5 && rl2.x.e.id === 'kit:clap' && rl2.x.down && rl2.xUp, 'the X bit of a helper frame plays pad X (Clap) and lets go with it: ' + J(rl2.x.e));
      ok(rl2.rumble.length >= 1 && rl2.rumble[0] === 'r', 'the hit is answered with a rumble message for the right grip: ' + J(rl2.rumble));
      ok(rl2.bank === 1 && rl2.mode === 'notes' && rl2.modeBack === 'drums', 'D-pad right = the next bank, View + Y = Notes, + X = Drums, from the real frames');
      ok(rl2.rt.n === 1 && rl2.rt.e.pad === 9 && rl2.rt.e.id === 'kit:hat' && rl2.rt.e.vel >= 100 && rl2.rtUp, 'the right trigger pulled fast and deep is a hard hit on RT (velocity ' + (rl2.rt.e && rl2.rt.e.vel) + ')');
    }
    ok(errs.length === 0, 'no page errors with the real module' + (errs.length ? ': ' + errs.join(' | ') : ''));
    await ctx.close();
  }

  await browser.close();
  console.log(fails ? '\nFAILED: ' + fails : '\nALL PASS');
  process.exit(fails ? 1 : 0);

})().catch(e => { console.error('FAIL (crash)', e); process.exit(1); });
