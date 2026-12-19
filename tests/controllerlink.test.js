// Controller Link (js/controllerlink.js, App.controllerLink): the page side of the Steam Controller,
// against tests/fake-controller-link.js (a real WebSocket server that speaks the helper's protocol).
// Covers: nothing connects at boot; connect -> hello -> 'ctl:link'; the address (a stored one only on
// localhost, by hand only on this PC); the 12 pads with the right numbers, button velocity from
// trackpad pressure, the 7 other buttons; trigger hits (fast = loud, slow = soft, one hit per pull,
// release under 4 %, a pull that stops, a tap, a hidden page) and 'ctl:press'; stick dead zone and
// touch gate; trackpads; thinning (about 60 a second, the last value arrives, an edge is never held
// back or lost, also in one burst on the wire); rumble clamps and its 15 ms per side; quiet (never by
// itself, asked twice = sent once, off before a disconnect, asked again after the helper restarts);
// the helper going away (everything let go) and coming back (1 s, 2 s, 5 s, 10 s; not while hidden);
// the window getting the focus back = a look at once; no helper = 'no-helper', one toast only after a
// pressed Connect, nothing in the console; a helper that never says hello (kept and listened to, its
// first frame links it); the hook's own link (simulate() with no socket: what the Beat Pad suite can
// use), a listener that disconnects in the middle of a frame; and the live https origin reaching
// ws://127.0.0.1 (mixed content; Chrome's Local network access: allowed, asking, the question closed
// without an answer, blocked, blocked without a question; another site turned away by the helper's
// Origin check). Every frame time is a fixed number: nothing reads the time of day.
// The live-origin part depends on the Chromium build: what a build cannot show is a SKIP line, not a FAIL.
// A gear.html without the module's <script> (a branch without the Beat Pad tab) gets the file from the suite.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), net = require('net');
const env = require('./env');
const link = require('./fake-controller-link');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }
const J = JSON.stringify;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const FULL = 32767;

// ---- the helper's clock: a fixed start, 4 ms a frame unless told otherwise --------------------
let TS = 1000000;
const tick = d => (TS += d == null ? 4 : d);
const F = (o, dt) => link.frame(Object.assign({}, o || {}, { ts: tick(dt) }));
// a trigger pulled at a steady pace from rest: `fullMs` = the time the whole travel would take
function pull(side, fullMs, to, extra) {
  const out = [F(Object.assign({ [side]: 0 }, extra))];
  for (let t = 4, v = 0; v < to; t += 4) { v = Math.min(to, t / fullMs); out.push(F(Object.assign({ [side]: v }, extra))); }
  return out;
}

async function freePort() { const s = net.createServer(); await new Promise(r => s.listen(0, '127.0.0.1', r)); const p = s.address().port; await new Promise(r => s.close(r)); return p; }

const SPY = () => {
  // every WebSocket the page opens, with the page's clock
  const Real = window.WebSocket; window.__ws = [];
  window.WebSocket = class extends Real { constructor(u, p) { super(u, p); window.__ws.push({ url: String(u), at: performance.now() }); } };
};
const COLLECT = () => {
  window.__ev = [];
  ['link', 'pad', 'press', 'stick', 'touchpad', 'btn'].forEach(n => App.on('ctl:' + n, d => window.__ev.push([n, JSON.parse(JSON.stringify(d)), performance.now()])));
};
let injected = null;
async function ready(page, base) {
  await page.waitForFunction(() => window.App && App.active);
  const has = await page.evaluate(() => !!(window.App && App.controllerLink));
  if (!has) await page.addScriptTag({ url: new URL('js/controllerlink.js', base).href });
  if (injected === null) injected = !has;
  await page.waitForFunction(() => window.App && App.controllerLink && window.SLControllerLink);
  await page.evaluate(COLLECT);
}
async function newPage(browser, opts) {
  opts = opts || {};
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  await ctx.addInitScript(([cfg, stored]) => {
    ['help.seen', 'help.done', 'qz.landed'].forEach(k => localStorage.setItem('guitarlab.' + k, 'true'));
    if (stored) localStorage.setItem('guitarlab.bp.linkUrl', JSON.stringify(stored));
    if (cfg) window.SL_CTL_CONFIG = cfg;
  }, [opts.cfg || null, opts.stored || null]);
  await ctx.addInitScript(SPY);
  const page = await ctx.newPage(), errs = [], cons = [];
  page.on('pageerror', e => errs.push(e.message));
  page.on('console', m => cons.push(m.type() + ': ' + m.text()));
  await page.goto(env.GEAR_URL);
  await ready(page, env.GEAR_URL);
  return { ctx, page, errs, cons };
}
const st = page => page.evaluate(() => { const s = App.controllerLink.state(); return { linked: s.linked, conn: s.conn, wanted: s.wanted, reason: s.reason, quiet: s.quiet, v: s.v, url: s.url, retryIn: s.retryIn, text: s.text, last: s.last, lastPad: s.lastPad, lastAt: s.lastAt, ts: s.frame.ts }; });
const mark = page => page.evaluate(() => window.__ev.length);
const since = (page, n, kind) => page.evaluate(([n, kind]) => window.__ev.slice(n).filter(e => !kind || e[0] === kind).map(e => [e[0], e[1]]), [n, kind || '']);
// frames fed straight into the module: what comes back was said DURING the call (nothing waited)
const sim = (page, frames) => page.evaluate(fs => { const n = window.__ev.length; fs.forEach(f => SLControllerLink.simulate(f)); return window.__ev.slice(n).map(e => [e[0], e[1]]); }, frames);
const only = (evs, kind) => evs.filter(e => e[0] === kind).map(e => e[1]);
const until = (page, fn, arg, ms) => page.waitForFunction(fn, arg, { timeout: ms || 5000 }).then(() => true, () => false);
const linkedNow = (page, ms) => until(page, () => App.controllerLink.state().linked, null, ms || 8000);
const reasonIs = (page, r, ms) => until(page, r => App.controllerLink.state().reason === r, r, ms || 8000);
const toastNow = page => page.evaluate(() => { const el = document.getElementById('app-toast'); return { text: el && !el.hidden ? el.textContent : '', n: App.toast.n || 0 }; });
const hide = (page, on) => page.evaluate(on => {
  if (on) Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); else delete document.hidden;
  document.dispatchEvent(new Event('visibilitychange'));
}, on);
// frames over the wire: wait until the page has read the last one
async function wire(h, page, frames) { h.burst(frames); const lastTs = frames[frames.length - 1].ts; return until(page, ts => SLControllerLink.state().frame.ts === ts, lastTs, 5000); }
const noPing = h => h.got().filter(e => e.m.t !== 'ping').map(e => e.m);

(async () => {
  const browser = await chromium.launch({ executablePath: env.CHROMIUM, args: ['--autoplay-policy=no-user-gesture-required'] });
  const h = link.make({ conn: 'usb' });
  await h.start();
  const origin = new URL(env.GEAR_URL).origin;

  // =============================================================================================
  console.log('# boot: nothing connects');
  const A = await newPage(browser, { stored: h.url });
  const page = A.page;
  console.log('  (' + (injected ? 'gear.html has no <script> for js/controllerlink.js yet: the suite added the file' : 'gear.html loads js/controllerlink.js itself') + ')');
  await sleep(500);
  let s = await st(page);
  const boot = await page.evaluate(port => ({ ws: window.__ws.filter(w => w.url.indexOf(':' + port) > 0 || w.url.indexOf(':4596') > 0).length, api: ['connect', 'disconnect', 'state', 'rumble', 'hit', 'quiet'].filter(k => typeof App.controllerLink[k] !== 'function'),
    hook: ['parseState', 'simulate', 'reset'].filter(k => typeof SLControllerLink[k] !== 'function'), btnVel: App.controllerLink.btnVel, back: SLControllerLink.BACKOFF, def: SLControllerLink.DEFAULT_URL,
    r: App.controllerLink.rumble('l', 30, 0.5), q: App.controllerLink.quiet(false), hit: App.controllerLink.hit(100), ev: window.__ev.length }), h.port);
  ok(boot.ws === 0 && h.opened === 0, 'nothing connects at boot: no WebSocket to the helper, the helper saw nobody');
  ok(!s.linked && s.conn === 'none' && s.last === null && s.lastPad === null && s.wanted === false && s.reason === null, 'state() at boot: not linked, no controller, nothing wanted: ' + J(s));
  ok(boot.api.length === 0 && boot.hook.length === 0 && boot.btnVel === 100, 'App.controllerLink has connect / disconnect / state / rumble / hit / quiet, btnVel 100; the hook has parseState / simulate / reset');
  ok(J(boot.back) === J([1000, 2000, 5000, 10000]) && boot.def === 'ws://127.0.0.1:4596', 'it looks again after 1 s, 2 s, 5 s, 10 s, at ws://127.0.0.1:4596: ' + J(boot.back));
  ok(boot.r === false && boot.q === false && boot.hit === false && boot.ev === 0 && h.got().length === 0, 'rumble / hit / quiet before a link send nothing and say so (false)');
  ok(s.url === h.url, 'a stored address (bp.linkUrl) is used on a page served from localhost: ' + s.url);
  const src = fs.readFileSync(path.join(env.ROOT, 'js/controllerlink.js'), 'utf8');
  ok(!/console\s*\./.test(src) && !/Date\.now|new Date/.test(src), 'the module never writes to the console and never reads the time of day');

  // =============================================================================================
  console.log('# connect -> hello -> ctl:link');
  let m = await mark(page);
  await page.evaluate(() => { App.controllerLink.quiet(false); App.controllerLink.connect(); });
  ok(await linkedNow(page), 'connect() links to the helper');
  let ev = only(await since(page, m), 'link');
  ok(J(ev) === J([{ linked: false, conn: 'none', reason: 'connecting' }, { linked: true, conn: 'usb', reason: null }]), "'ctl:link' says connecting, then linked with the controller on USB: " + J(ev));
  s = await st(page);
  ok(s.linked && s.conn === 'usb' && s.wanted && s.v === 1 && s.reason === null && /USB cable/.test(s.text), 'state(): linked, usb, wanted, protocol 1: ' + s.text);
  ok(h.opened === 1 && h.origins[0] === origin, 'one socket, and the helper saw the page as ' + h.origins[0]);
  await page.evaluate(() => { App.controllerLink.connect(); App.controllerLink.connect(true); window.dispatchEvent(new Event('focus')); });
  await sleep(300);
  ok(h.opened === 1 && (await page.evaluate(() => window.__ws.length)) === 1, 'connect() again while linked opens nothing new (nor does the window getting the focus)');
  ok(noPing(h).length === 0, 'the module asks for nothing by itself after hello: no quiet, no rumble (' + J(noPing(h)) + ')');
  m = await mark(page);
  h.setConn('wireless'); await until(page, () => App.controllerLink.state().conn === 'wireless');
  h.setConn('none'); await until(page, () => App.controllerLink.state().conn === 'none');
  s = await st(page);
  h.setConn('usb'); await until(page, () => App.controllerLink.state().conn === 'usb');
  ev = only(await since(page, m), 'link');
  ok(J(ev) === J([{ linked: true, conn: 'wireless', reason: null }, { linked: true, conn: 'none', reason: null }, { linked: true, conn: 'usb', reason: null }]), "a 'conn' message = 'ctl:link' each time: " + J(ev.map(e => e.conn)));
  ok(s.linked && /controller is off/.test(s.text), 'conn none = still linked, the controller is off: ' + s.text);

  // =============================================================================================
  console.log('# the 12 pads, over the wire');
  m = await mark(page);
  const order = [];
  const padFrames = [F({}, 1000)];
  for (let p = 1; p <= 12; p++) {
    if (p === 1) padFrames.push(F({ lt: 0.9 }), F({ lt: 0 }));
    else if (p === 9) padFrames.push(F({ rt: 0.9 }), F({ rt: 0 }));
    else padFrames.push(F({ b: [link.PADS[p]] }), F({}));
    order.push(p + ':on', p + ':off');
  }
  ok(await wire(h, page, padFrames), 'the page read the frames');
  ev = only(await since(page, m), 'pad');
  ok(J(ev.map(e => e.pad + ':' + (e.on ? 'on' : 'off'))) === J(order), 'pads 1-12 = LT LB L4 L5 X Y A B RT RB R4 R5, each on then off: ' + ev.map(e => e.pad + (e.on ? '+' : '-')).join(' '));
  ok(ev.filter(e => e.pad !== 1 && e.pad !== 9).every(e => e.src === 'button' && e.vel === 100) && ev.filter(e => e.pad === 1 || e.pad === 9).every(e => e.src === 'trigger' && e.vel === 127),
    'button pads: src button, velocity 100 (btnVel); trigger pads: src trigger, a pull that is there in one frame = 127');
  ok(ev.every((e, i) => e.ts === padFrames[i + 1].ts), "each 'ctl:pad' carries the ts of its frame");

  // =============================================================================================
  console.log('# button pads and the other buttons');
  tick(1000);
  const P = FULL;
  let r = await sim(page, [F({ b: ['A'] }), F({}), F({ b: ['A', 'LPAD_TOUCH'], lpp: P }), F({}), F({ b: ['A', 'RPAD_TOUCH'], rpp: 16384 }), F({}), F({ b: ['A', 'LPAD_TOUCH'], lpp: 1 }), F({})]);
  let pads = only(r, 'pad').filter(e => e.on);
  ok(J(pads.map(e => e.vel)) === J([100, 127, 84, 40]), 'velocity: 100 with no trackpad pressed; 40..127 from how hard a trackpad is pressed (full 127, half 84, barely 40): ' + J(pads.map(e => e.vel)));
  r = await sim(page, [F({ b: ['A'], lpp: P, rpp: 9000 }), F({}), F({ b: ['A', 'LPAD_TOUCH', 'RPAD_TOUCH'], lpp: 3000, rpp: 20000 }), F({}), F({ b: ['A', 'RPAD_CLICK'], rpp: 9000 }), F({})]);
  pads = only(r, 'pad').filter(e => e.on);
  ok(J(pads.map(e => e.vel)) === J([100, 93, 64]), 'a trackpad counts only with a thumb on it (pressure read at rest = 100); two pressed = the harder one (93); a click counts (64): ' + J(pads.map(e => e.vel)));
  r = await page.evaluate(fs => { App.controllerLink.tune.pressFrom = 0.25; const n = window.__ev.length; fs.forEach(f => SLControllerLink.simulate(f)); App.controllerLink.tune.pressFrom = SLControllerLink.DEFAULTS.pressFrom; return window.__ev.slice(n).filter(e => e[0] === 'pad' && e[1].on).map(e => e[1].vel); },
    [F({ b: ['A', 'LPAD_TOUCH'], lpp: 8000 }), F({}), F({ b: ['A', 'LPAD_TOUCH'], lpp: 16384 }), F({}), F({ b: ['A', 'LPAD_TOUCH'], lpp: P }), F({})]);
  ok(J(r) === J([100, 69, 127]), 'tune.pressFrom = how hard a thumb must press before it counts (0.25: a resting thumb = 100, half = 69, full = 127): ' + J(r));
  r = await page.evaluate(fs => { const out = []; [64, 500, 0, 100].forEach((v, i) => { App.controllerLink.btnVel = v; const n = window.__ev.length; SLControllerLink.simulate(fs[i * 2]); SLControllerLink.simulate(fs[i * 2 + 1]); out.push(window.__ev.slice(n).filter(e => e[0] === 'pad' && e[1].on)[0][1].vel); }); return out; },
    [F({ b: ['Y'] }), F({}), F({ b: ['Y'] }), F({}), F({ b: ['Y'] }), F({}), F({ b: ['Y'] }), F({})]);
  ok(J(r) === J([64, 127, 1, 100]), 'App.controllerLink.btnVel sets it, kept inside 1-127: ' + J(r));
  r = await sim(page, [F({ b: ['B', 'X'] }), F({ b: ['B', 'X', 'LSTICK_TOUCH'], lx: 20000 }), F({ b: ['B', 'X', 'LSTICK_TOUCH'], lx: 21000 }), F({ b: ['X'] }), F({})]);
  ok(J(only(r, 'pad').map(e => e.pad + (e.on ? '+' : '-'))) === J(['5+', '8+', '8-', '5-']), 'two buttons in one frame = two pads; a held button does not hit again: ' + only(r, 'pad').map(e => e.pad + (e.on ? '+' : '-')).join(' '));
  const NAMES = { dup: 'DUP', ddown: 'DDOWN', dleft: 'DLEFT', dright: 'DRIGHT', menu: 'MENU', view: 'VIEW', qa: 'QA' };
  const bf = []; Object.keys(NAMES).forEach(n => { bf.push(F({ b: [NAMES[n]] }), F({})); });
  r = await sim(page, bf);
  ok(J(only(r, 'btn').map(e => e.name + (e.on ? '+' : '-'))) === J(Object.keys(NAMES).reduce((a, n) => a.concat([n + '+', n + '-']), [])) && only(r, 'pad').length === 0,
    "'ctl:btn' for D-pad up / down / left / right, Menu, View, Quick Access, down and up: " + only(r, 'btn').filter(e => e.on).map(e => e.name).join(' '));
  r = await sim(page, [F({ b: ['STEAM'] }), F({}), F({ b: ['L3'] }), F({}), F({ b: ['R3'] }), F({}), F({ b: ['LT_FULL', 'RT_FULL'] }), F({})]);
  ok(only(r, 'btn').length === 0 && only(r, 'pad').length === 0, "Steam, the stick clicks and the full-pull flags are no pad and no 'ctl:btn'");
  ok(J(only(r, 'stick').map(e => e.side + ':' + e.click)) === J(['l:true', 'l:false', 'r:true', 'r:false']), 'a stick click is the click field of its stick: ' + J(only(r, 'stick').map(e => e.side + ':' + e.click)));
  r = await sim(page, [F({ b: ['QA', 'X'] }), F({})]);
  ok(J(r.filter(e => e[0] === 'btn' || e[0] === 'pad').map(e => e[0] + (e[1].on ? '+' : '-'))) === J(['btn+', 'pad+', 'pad-', 'btn-']), 'Quick Access (the shift) pressed in the same frame as a pad lands before it, and lets go after it');
  await sim(page, [F({ b: ['DUP'] }), F({})]);
  s = await st(page);
  ok(s.last === 'D-pad up' && s.lastPad === null && typeof s.lastAt === 'number', "state().last is the name of the last control pressed: '" + s.last + "'");
  await sim(page, [F({ b: ['R5'] }), F({})]);
  s = await st(page);
  const lastR5 = [s.last, s.lastPad];
  await sim(page, [F({ lt: 0.9 }), F({})]);
  s = await st(page);
  ok(J(lastR5) === J(['R5', 12]) && s.last === 'LT' && s.lastPad === 1, 'a pad there has its number beside it (lastPad): ' + J(lastR5) + ', ' + J([s.last, s.lastPad]));

  // =============================================================================================
  console.log('# trigger pads');
  tick(1000);
  const speeds = [8, 16, 24, 40, 80, 200, 1000], vels = [];
  let onePer = true, offOk = true;
  for (const ms of speeds) {
    r = await sim(page, pull('lt', ms, 0.7).concat([F({ lt: 0.7 }), F({ lt: 0.7 })]));
    const on = only(r, 'pad');
    if (on.length !== 1 || !on[0].on || on[0].pad !== 1 || on[0].src !== 'trigger') onePer = false;
    vels.push(on.length ? on[0].vel : -1);
    r = await sim(page, [F({ lt: 0.3 }), F({ lt: 0.01 })]);
    const off = only(r, 'pad');
    if (off.length !== 1 || off[0].on || off[0].vel !== vels[vels.length - 1]) offOk = false;
    tick(500);
  }
  ok(onePer, 'one hit per pull, on pad 1 (LT), however long it is held');
  ok(vels[0] === 127, 'a fast pull (6 % to 60 % inside 8 ms) = velocity 127');
  ok(vels.every((v, i) => i === 0 || v < vels[i - 1]), 'the slower the pull, the softer the hit: ' + speeds.map((ms, i) => ms + ' ms ' + vels[i]).join(', '));
  ok(vels[3] >= 60 && vels[3] <= 100 && vels[5] <= 35 && vels[6] <= 12 && vels[6] >= 1, 'a medium pull lands in the middle (' + vels[3] + '), a slow one is soft (' + vels[5] + '), a squeeze the softest (' + vels[6] + ')');
  ok(offOk, 'the release carries the velocity of its hit');
  // a real fast hit comes after a rest: the frame before is old
  r = await sim(page, [F({}), F({ rt: 0.45 }, 700), F({ rt: 0.9 })]);
  ok(only(r, 'pad').length === 1 && only(r, 'pad')[0].pad === 9 && only(r, 'pad')[0].vel === 127, 'RT is pad 9; a hard hit after a rest (the frame before is old) is still 127');
  await sim(page, [F({ rt: 0 })]);
  r = await sim(page, [F({ lt: 1802 }, 500), F({ lt: 1802 })]);
  const a55 = only(r, 'pad').length;
  r = await sim(page, [F({ lt: 2294 })].concat([0, 0, 0].map(() => F({ lt: 2294 }))));
  const a70 = only(r, 'pad');
  r = await sim(page, [F({ lt: 1475 })]);
  const a45 = only(r, 'pad').length;
  r = await sim(page, [F({ lt: 1147 })]);
  const a35 = only(r, 'pad');
  r = await sim(page, [F({ lt: 1640 }), F({ lt: 1900 })]);
  const a58 = only(r, 'pad').length;
  r = await sim(page, [F({ lt: 2100 }), F({ lt: 2150 }), F({ lt: 2200 }), F({ lt: 2250 }), F({ lt: 0 })]);
  const again = only(r, 'pad');
  ok(a55 === 0 && a70.length === 1 && a70[0].on, 'a pull to 5.5 % is no hit; past 6 % it is');
  ok(a45 === 0 && a35.length === 1 && !a35[0].on, 'back to 4.5 % it is still held; under 4 % it ends');
  ok(a58 === 0 && again.length === 2 && again[0].on && !again[1].on, 'between 4 % and 6 % nothing happens; past 6 % again = the next hit');
  // both triggers at once
  r = await sim(page, [F({}, 500), F({ lt: 0.8, rt: 0.8 }), F({ lt: 0.8, rt: 0 }), F({})]);
  ok(J(only(r, 'pad').map(e => e.pad + (e.on ? '+' : '-'))) === J(['1+', '9+', '9-', '1-']), 'the two triggers are two pads, each on its own: ' + only(r, 'pad').map(e => e.pad + (e.on ? '+' : '-')).join(' '));
  // a pull that stops before it is measured: no more frames come, the hit still sounds
  m = await mark(page);
  r = await sim(page, [F({}, 500), F({ lt: 0.3 })]);
  const waiting = only(r, 'pad').length;
  const stopped = await until(page, ts => window.__ev.some(e => e[0] === 'pad' && e[1].ts === ts && e[1].on), TS, 3000);
  await sleep(60);
  ev = only(await since(page, m), 'pad');
  ok(waiting === 0 && stopped && ev.length === 1 && ev[0].on && ev[0].pad === 1 && ev[0].ts === TS && ev[0].vel > 40 && ev[0].vel < 120, 'a pull that stops at 30 % waits to be measured, then sounds by itself (velocity ' + (ev[0] || {}).vel + '), once');
  r = await sim(page, [F({ lt: 0 })]);
  ok(only(r, 'pad').length === 1 && !only(r, 'pad')[0].on, 'and it ends when the trigger is let go');
  // a tap that is over before it is measured: on and off, nothing lost
  r = await sim(page, [F({}, 500), F({ lt: 0.2 }), F({ lt: 0.01 })]);
  ok(J(only(r, 'pad').map(e => e.on)) === J([true, false]), 'a tap that is over before it is measured still gives its hit and its release');
  // a pull that turns back before the top is judged at once
  r = await sim(page, [F({}, 500), F({ lt: 0.25 }), F({ lt: 0.22 })]);
  ok(only(r, 'pad').length === 1 && only(r, 'pad')[0].on && only(r, 'pad')[0].ts === TS, 'a pull that turns back is judged at once');
  await sim(page, [F({ lt: 0 })]);
  // a hidden page has slow timers: it does not wait
  await hide(page, true);
  r = await sim(page, [F({}, 500), F({ lt: 0.3 })]);
  await hide(page, false);
  ok(only(r, 'pad').length === 1 && only(r, 'pad')[0].on, 'a hidden page (slow timers) does not wait: the hit sounds on the frame past 6 %');
  await sim(page, [F({ lt: 0 })]);
  r = await page.evaluate(fs => { App.controllerLink.tune.trigWindowMs = 0; const n = window.__ev.length; fs.forEach(f => SLControllerLink.simulate(f)); App.controllerLink.tune.trigWindowMs = SLControllerLink.DEFAULTS.trigWindowMs; return window.__ev.slice(n).filter(e => e[0] === 'pad').map(e => e[1]); },
    [F({}, 500), F({ lt: 0.3 }), F({ lt: 0 })]);
  ok(r.length === 2 && r[0].on && !r[1].on, 'tune.trigWindowMs 0 = no wait at all');
  // a frame without ts still works (the page clock stands in)
  r = await page.evaluate(() => { const n = window.__ev.length; SLControllerLink.simulate({ t: 'state', rt: 32767 }); SLControllerLink.simulate({ t: 'state', rt: 0 }); return window.__ev.slice(n).filter(e => e[0] === 'pad').map(e => e[1].pad + (e[1].on ? '+' : '-')); });
  ok(J(r) === J(['9+', '9-']), 'a helper that sends no ts still plays (the page clock stands in)');
  await sim(page, [F({}, 500)]);

  console.log("# 'ctl:press': the pull of a held trigger");
  tick(1000);
  r = await sim(page, [F({}), F({ lt: 0.03 }), F({ lt: 0.05 })]);
  ok(only(r, 'press').length === 0, 'no pressure before the hit');
  const sweep = [F({ lt: 0.35 }), F({ lt: 0.65 })];
  for (let i = 1; i <= 25; i++) sweep.push(F({ lt: 0.65 + 0.35 * i / 25 }));
  m = await mark(page);
  r = await sim(page, sweep);
  let pr = only(r, 'press');
  ok(only(r, 'pad').length === 1 && pr.length >= 5 && pr.length <= 8 && pr.every(e => e.pad === 1 && e.amt >= 0.6 && e.amt <= 1), 'while held, the pull comes as amt 0..1 on pad 1: ' + pr.length + ' values for 100 ms of pulling');
  ok(pr.every((e, i) => i === 0 || (e.amt > pr[i - 1].amt && e.ts - pr[i - 1].ts >= 16)), 'thinned: never two inside 16 ms of the helper clock: ' + pr.map(e => e.amt.toFixed(2)).join(' '));
  await sleep(80);
  ev = only(await since(page, m), 'press');
  ok(ev.length >= pr.length && ev.length <= pr.length + 1 && ev[ev.length - 1].amt === 1 && ev[ev.length - 1].ts === TS, 'the last value always arrives (the pull stopped at ' + ev[ev.length - 1].amt + '): ' + (ev.length - pr.length) + ' value came after the frames');
  r = await sim(page, [F({ lt: 0.5 }), F({ lt: 0.02 })]);
  ok(J(r.filter(e => e[0] === 'pad' || e[0] === 'press').slice(-2).map(e => e[0] + ':' + (e[0] === 'pad' ? e[1].on : e[1].amt))) === J(['pad:false', 'press:0']), 'letting go: the pad ends and the pressure is 0, at once');

  // =============================================================================================
  console.log('# sticks: dead zone and touch');
  tick(1000);
  const ax = v => (v - 8000) / (FULL - 8000);
  r = await sim(page, [F({ b: ['LSTICK_TOUCH'] }, 20), F({ b: ['LSTICK_TOUCH'], lx: 7999 }, 20), F({ b: ['LSTICK_TOUCH'], lx: 8000, ly: -8000 }, 20), F({ b: ['LSTICK_TOUCH'], lx: 20000 }, 20),
    F({ b: ['LSTICK_TOUCH'], lx: 32767, ly: 32767 }, 20), F({ b: ['LSTICK_TOUCH'], lx: -32768, ly: -20000 }, 20), F({ b: ['LSTICK_TOUCH'], lx: 500, ly: -300 }, 20)]);
  let sk = only(r, 'stick');
  ok(sk.length === 5 && sk.every(e => e.side === 'l' && e.touch === true), 'left stick, thumb on it: one event per change that counts (' + sk.length + ')');
  ok(sk[0].x === 0 && sk[0].y === 0 && Math.abs(sk[1].x - ax(20000)) < 1e-12 && sk[1].y === 0, 'inside 8000 of 32767 it is at rest; past it the value starts from 0 (20000 = ' + sk[1].x.toFixed(4) + ')');
  ok(sk[2].x === 1 && sk[2].y === 1 && sk[3].x === -1 && Math.abs(sk[3].y + ax(20000)) < 1e-12, 'full throw = 1 / -1 on each axis: ' + J([sk[2].x, sk[2].y, sk[3].x]));
  ok(sk[4].x === 0 && sk[4].y === 0, 'back inside the dead zone = 0, 0');
  r = await sim(page, [F({}, 20), F({ lx: 20000, ly: 20000 }, 20), F({ lx: 7700 }, 4), F({ lx: -6000 }, 4), F({ lx: 3000 }, 4), F({}, 4)]);
  sk = only(r, 'stick');
  ok(sk.length === 1 && J([sk[0].side, sk[0].x, sk[0].y, sk[0].touch, sk[0].click]) === J(['l', 0, 0, false, false]),
    'no thumb on it = nothing: a stick pushed without touch, and its bounce after letting go, send no values (only the thumb leaving): ' + J(sk));
  r = await sim(page, [F({ b: ['LSTICK_TOUCH'], lx: 30000 }, 20), F({ lx: 7700 }, 4)]);
  sk = only(r, 'stick');
  ok(sk.length === 2 && sk[1].x === 0 && sk[1].y === 0 && sk[1].touch === false && sk[1].ts === TS, 'letting go while pushed: 0, 0 at once, 4 ms after the last value (an edge is never held back)');
  r = await sim(page, [F({ b: ['RSTICK_TOUCH'], rx: 32767, ry: -32768 }, 20), F({ b: ['LSTICK_TOUCH'], rx: 32767 }, 20), F({}, 20)]);
  sk = only(r, 'stick');
  ok(J(sk.map(e => [e.side, e.x, e.y, e.touch])) === J([['r', 1, -1, true], ['l', 0, 0, true], ['r', 0, 0, false], ['l', 0, 0, false]]), 'the right stick is side r with its own touch bit (a thumb on the left one does not count for it): ' + J(sk.map(e => [e.side, e.x, e.y, e.touch])));

  console.log('# trackpads');
  tick(1000);
  r = await sim(page, [F({ b: ['LPAD_TOUCH'], lpx: 32766, lpy: -32766, lpp: FULL }, 20), F({ b: ['LPAD_TOUCH'], lpx: 16383, lpy: 0, lpp: 16384 }, 20), F({ b: ['LPAD_TOUCH'], lpx: -32768, lpy: 32767, lpp: 40000 }, 20),
    F({ b: ['LPAD_TOUCH', 'LPAD_CLICK'], lpx: -32768, lpy: 32767, lpp: 40000 }, 4), F({}, 4)]);
  let tp = only(r, 'touchpad');
  ok(tp.length === 5 && tp.every(e => e.side === 'l'), 'left trackpad: ' + tp.length + ' events');
  ok(J([tp[0].x, tp[0].y, tp[0].p, tp[0].touch]) === J([1, -1, 1, true]) && tp[1].x === 0.5 && tp[1].y === 0 && Math.abs(tp[1].p - 16384 / FULL) < 1e-12, 'x / y -1..1 and pressure 0..1: full ' + J([tp[0].x, tp[0].y, tp[0].p]) + ', half ' + J([tp[1].x, +tp[1].p.toFixed(3)]));
  ok(J([tp[2].x, tp[2].y, tp[2].p]) === J([-1, 1, 1]), 'values past the range stay at the edge');
  ok(tp[3].click === true && tp[3].ts === tp[2].ts + 4 && J([tp[4].x, tp[4].y, tp[4].p, tp[4].touch, tp[4].click]) === J([0, 0, 0, false, false]) && tp[4].ts === TS, 'a click and the thumb leaving are edges: said at once, 4 ms apart');
  r = await sim(page, [F({ b: ['RPAD_TOUCH'], rpx: -16383, rpy: 32766, rpp: 8000 }, 20), F({}, 20)]);
  tp = only(r, 'touchpad');
  ok(tp.length === 2 && tp[0].side === 'r' && tp[0].x === -0.5 && tp[0].y === 1 && tp[0].touch && !tp[1].touch, 'the right trackpad is side r: ' + J([tp[0].x, tp[0].y]));
  r = await page.evaluate(f => {
    const a = SLControllerLink.parseState(f), b = SLControllerLink.parseState({ t: 'state', lt: 16384, ts: 77 }, a), c = SLControllerLink.parseState(null), d = SLControllerLink.parseState({ t: 'state', b: 'x', lt: null, ts: 5 });
    return { a: [a.ts, a.b, a.lt, a.rt, a.ls, a.rs, a.lp, a.rp], b: [b.ts, b.b, b.lt, b.rt, b.lp.x, b.rs.x], c, d: [d.b, d.lt] };
  }, link.frame({ b: ['A', 'RSTICK_TOUCH', 'LPAD_TOUCH'], lt: FULL, rt: 0.5, rx: 32767, ry: 8000, lpx: 16383, lpy: -16383, lpp: FULL, ts: 42 }));
  ok(J(r.a) === J([42, link.mask(['A', 'RSTICK_TOUCH', 'LPAD_TOUCH']), 1, 16384 / FULL, { x: 0, y: 0, touch: false, click: false }, { x: 1, y: 0, touch: true, click: false }, { x: 0.5, y: -0.5, p: 1, touch: true, click: false }, { x: 0, y: 0, p: 0, touch: false, click: false }]),
    'parseState() is the one reader of a frame: bits, triggers 0..1, sticks, trackpads');
  ok(J(r.b) === J([77, link.mask(['A', 'RSTICK_TOUCH', 'LPAD_TOUCH']), 16384 / FULL, 16384 / FULL, 0.5, 1]) && r.c === null && J(r.d) === J([0, 0]), 'a field the helper leaves out keeps its last value; junk is not a frame, junk fields are 0');
  r = await page.evaluate(() => { const T = App.controllerLink.tune, out = [SLControllerLink.parseState({ t: 'state', ts: 5000 }).ts]; T.tsMs = 0.001; out.push(SLControllerLink.parseState({ t: 'state', ts: 5000 }).ts); T.tsMs = SLControllerLink.DEFAULTS.tsMs; T.stickUp = -1; T.padUp = -1;
    const f = SLControllerLink.parseState({ t: 'state', b: (1 << 24) | (1 << 25), lx: 20000, ly: 32767, lpx: 16383, lpy: 32766, ts: 1 }); out.push(f.ls.x > 0, f.ls.y, f.lp.x, f.lp.y); T.stickUp = 1; T.padUp = 1; return out; });
  ok(J(r) === J([5000, 5, true, -1, 0.5, -1]), 'the numbers to turn on the real controller: tune.tsMs (a helper clock that does not count ms), tune.stickUp / tune.padUp -1 (up reads negative): ' + J(r));

  // =============================================================================================
  console.log('# thinning: about 60 a second, and an edge is never held back or lost');
  tick(1000);
  await sim(page, [F({}), F({ lt: 0.62 }), F({ lt: 0.62 })]);            // LT held (a hit), so its pressure moves too
  tick(1000);
  const N = 250, run = [];
  for (let i = 0; i < N; i++) {
    const b = ['LPAD_TOUCH', 'LSTICK_TOUCH']; if (i % 2) b.push('A'); if (Math.floor(i / 5) % 2) b.push('QA');
    run.push(F({ b, lt: 0.62 + 0.38 * i / (N - 1), lpx: Math.round(-32766 + 65532 * i / (N - 1)), lpy: 1000, lpp: 5000, lx: Math.round(9000 + 23767 * i / (N - 1)) }));
  }
  m = await mark(page);
  r = await sim(page, run);
  const span = run[N - 1].ts - run[0].ts;
  const kinds = { touchpad: only(r, 'touchpad'), stick: only(r, 'stick'), press: only(r, 'press') };
  ok(span === 996, 'one second of frames, 250 of them, every control moving in each');
  ok(Object.keys(kinds).every(k => kinds[k].length >= 60 && kinds[k].length <= 64), 'each moving control says about 60 values in that second: ' + Object.keys(kinds).map(k => k + ' ' + kinds[k].length).join(', '));
  ok(Object.keys(kinds).every(k => kinds[k].every((e, i) => i === 0 || e.ts - kinds[k][i - 1].ts >= 16)), 'never two values of one control inside 16 ms');
  const aEdges = only(r, 'pad').filter(e => e.pad === 7), qEdges = only(r, 'btn').filter(e => e.name === 'qa');
  ok(aEdges.length === N - 1 && aEdges.every((e, i) => e.on === (i % 2 === 0) && e.ts === run[i + 1].ts), 'a button hammered on every frame: all ' + aEdges.length + ' edges come, each on its own frame (never held back, never lost)');
  ok(qEdges.length === 49 && qEdges.every((e, i) => e.on === (i % 2 === 0) && e.ts === run[(i + 1) * 5].ts), "and the 'ctl:btn' edges too: " + qEdges.length);
  await sleep(80);
  ev = await since(page, m);
  const lastOf = k => { const l = only(ev, k); return l[l.length - 1]; };
  ok(lastOf('touchpad').x === 1 && lastOf('stick').x === 1 && lastOf('press').amt === 1 && ['touchpad', 'stick', 'press'].every(k => lastOf(k).ts === run[N - 1].ts) && ev.length - r.length <= 3,
    'the last value of each control arrives after the stream stops: pad x ' + lastOf('touchpad').x + ', stick x ' + lastOf('stick').x + ', pull ' + lastOf('press').amt + ' (' + (ev.length - r.length) + ' came after the frames)');
  r = await sim(page, [F({ b: ['LPAD_TOUCH', 'LSTICK_TOUCH'], lt: 1, lpx: 100, lpy: 1000, lpp: 5000, lx: 20000 }, 100), F({ b: ['LPAD_TOUCH', 'LSTICK_TOUCH'], lt: 1, lpx: 200, lpy: 1000, lpp: 5000, lx: 21000 }), F({})]);
  ok(J(r.slice(-4).map(e => e[0] + ':' + J(e[0] === 'pad' ? e[1].on : e[0] === 'press' ? e[1].amt : e[1].touch))) === J(['pad:false', 'press:0', 'stick:false', 'touchpad:false']) && r.slice(-4).every(e => e[1].ts === TS),
    'letting go of everything 4 ms after a value: the releases are said at once, the value that was waiting is dropped');
  // over the wire, in ONE write
  m = await mark(page);
  const burst = [F({}, 1000)];
  for (let i = 1; i <= 200; i++) burst.push(F({ b: i % 2 ? ['B', 'LPAD_TOUCH'] : ['LPAD_TOUCH'], lpx: i * 100, lpp: 3000 }));
  burst.push(F({}));
  ok(await wire(h, page, burst), 'a burst of 202 frames in one write reaches the page');
  ev = await since(page, m);
  const bEdges = only(ev, 'pad').filter(e => e.pad === 8);
  ok(bEdges.length === 200 && bEdges.every((e, i) => e.on === (i % 2 === 0) && e.vel >= 40 && e.vel <= 127), 'all 200 button edges of the burst come through, in order (' + bEdges.length + ')');
  ok(only(ev, 'touchpad').length >= 45 && only(ev, 'touchpad').length <= 54, 'while the trackpad in the same burst is thinned to ' + only(ev, 'touchpad').length + ' values for 0.8 s');

  // =============================================================================================
  console.log('# two thousand random frames: nothing hangs');
  {
    // a fixed seed: the same frames on every run
    let seed = 20261219;
    const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const pick = a => a[Math.floor(rnd() * a.length)];
    const BTNS = ['A', 'B', 'X', 'Y', 'QA', 'R3', 'VIEW', 'R4', 'R5', 'RB', 'DDOWN', 'DRIGHT', 'DLEFT', 'DUP', 'MENU', 'L3', 'STEAM', 'L4', 'L5', 'LB', 'RSTICK_TOUCH', 'RPAD_TOUCH', 'RPAD_CLICK', 'RT_FULL', 'LSTICK_TOUCH', 'LPAD_TOUCH', 'LPAD_CLICK', 'LT_FULL'];
    const cur = { b: 0, lt: 0, rt: 0, lx: 0, ly: 0, rx: 0, ry: 0, lpx: 0, lpy: 0, rpx: 0, rpy: 0, lpp: 0, rpp: 0 };
    const frames = [F({}, 1000)];
    for (let i = 0; i < 2000; i++) {
      for (let k = Math.floor(rnd() * 3); k > 0; k--) cur.b = (cur.b ^ link.mask(pick(BTNS))) >>> 0;
      ['lt', 'rt'].forEach(t => { const q = rnd(); cur[t] = q < 0.15 ? 0 : q < 0.3 ? Math.round(rnd() * 3000) : q < 0.6 ? Math.max(0, Math.min(FULL, cur[t] + Math.round((rnd() - 0.45) * 9000))) : q < 0.7 ? FULL : cur[t]; });
      ['lx', 'ly', 'rx', 'ry', 'lpx', 'lpy', 'rpx', 'rpy'].forEach(a => { if (rnd() < 0.5) cur[a] = Math.round((rnd() * 2 - 1) * 32767); else if (rnd() < 0.2) cur[a] = 0; });
      ['lpp', 'rpp'].forEach(a => { if (rnd() < 0.4) cur[a] = Math.round(rnd() * FULL); });
      frames.push(Object.assign({ t: 'state' }, cur, { ts: tick(pick([4, 4, 4, 4, 8, 12, 20, 300])) }));
    }
    frames.push(F({}));                                                   // and everything is let go
    m = await mark(page);
    r = await sim(page, frames);
    await sleep(120);
    ev = await since(page, m);
    const bad = [];
    const alt = (list, what) => { list.forEach((on, i) => { if (on !== (i % 2 === 0)) bad.push(what + ' #' + i + ' is ' + (on ? 'on' : 'off')); }); if (list.length % 2) bad.push(what + ' never ended'); };
    for (let p = 1; p <= 12; p++) alt(only(ev, 'pad').filter(e => e.pad === p).map(e => e.on), 'pad ' + p);
    ['qa', 'view', 'menu', 'dup', 'ddown', 'dleft', 'dright'].forEach(n => alt(only(ev, 'btn').filter(e => e.name === n).map(e => e.on), n));
    const hits = only(ev, 'pad'), sticks = only(ev, 'stick'), tps = only(ev, 'touchpad'), prs = only(ev, 'press');
    const inRange = hits.every(e => Number.isInteger(e.vel) && e.vel >= 1 && e.vel <= 127 && (e.src === 'trigger') === (e.pad === 1 || e.pad === 9)) && sticks.every(e => Math.abs(e.x) <= 1 && Math.abs(e.y) <= 1 && (e.touch || (e.x === 0 && e.y === 0))) &&
      tps.every(e => Math.abs(e.x) <= 1 && Math.abs(e.y) <= 1 && e.p >= 0 && e.p <= 1) && prs.every(e => (e.pad === 1 || e.pad === 9) && e.amt >= 0 && e.amt <= 1);
    const lastBy = (list, key, val) => { const l = list.filter(e => e[key] === val); return l[l.length - 1]; };
    const rest = ['l', 'r'].every(sd => { const a = lastBy(sticks, 'side', sd), b = lastBy(tps, 'side', sd); return a && b && a.x === 0 && a.y === 0 && !a.touch && !a.click && !b.touch && !b.click && b.p === 0; }) && [1, 9].every(p => { const a = lastBy(prs, 'pad', p); return a && a.amt === 0; });
    const inOrder = ev.every((e, i) => i === 0 || e[1].ts >= ev[i - 1][1].ts);
    ok(hits.length > 1500 && only(ev, 'btn').length > 500 && sticks.length > 300 && tps.length > 300 && prs.length > 100, 'the frames press, pull, push and touch everything at random: ' + hits.length + ' pad events, ' + only(ev, 'btn').length + ' button events, ' + sticks.length + ' stick, ' + tps.length + ' trackpad, ' + prs.length + ' pressure');
    ok(bad.length === 0, 'every pad and every button goes on, off, on, off, and ends off (none twice, none hanging)' + (bad.length ? ': ' + bad.slice(0, 5).join('; ') : ''));
    // counted from the frames themselves: every change of a button's bit, every pull past 6 % and every fall under 4 %
    const want = {}, got = {};
    const count = (o, k) => { o[k] = (o[k] || 0) + 1; };
    const BTN_OF = { QA: 'qa', VIEW: 'view', MENU: 'menu', DUP: 'dup', DDOWN: 'ddown', DLEFT: 'dleft', DRIGHT: 'dright' };
    let pb0 = 0; const held = { lt: false, rt: false };
    frames.forEach(f => {
      const ch = (f.b ^ pb0) >>> 0; pb0 = f.b;
      Object.keys(link.PADS).forEach(p => { if (ch & link.mask(link.PADS[p])) count(want, 'pad' + p); });
      Object.keys(BTN_OF).forEach(n => { if (ch & link.mask(n)) count(want, BTN_OF[n]); });
      [['lt', 1], ['rt', 9]].forEach(([t, p]) => { const v = f[t] / FULL; if (!held[t] && v >= 0.06) { held[t] = true; count(want, 'pad' + p); } else if (held[t] && v < 0.04) { held[t] = false; count(want, 'pad' + p); } });
    });
    hits.forEach(e => count(got, 'pad' + e.pad)); only(ev, 'btn').forEach(e => count(got, e.name));
    const diff = Object.keys(Object.assign({}, want, got)).filter(k => want[k] !== got[k]).map(k => k + ': ' + (got[k] || 0) + ' for ' + (want[k] || 0));
    ok(Object.keys(want).length === 19 && diff.length === 0, 'and exactly as many as the frames hold: each of the 12 pads and 7 buttons, every press and every release (no hit lost, none made up)' + (diff.length ? ': ' + diff.join('; ') : ''));
    ok(inRange, 'every value is in its range: velocity 1-127 (triggers are pads 1 and 9), x / y -1..1, pressure and pull 0..1, a stick without a thumb at 0, 0');
    ok(rest && inOrder, 'after the last frame everything is at rest (sticks 0, 0, no thumb anywhere, no pull), and the events came in the order of their frames');
    s = await st(page);
    ok(s.linked && s.ts === TS && A.errs.length === 0, 'and the link is as it was, without a page error');
  }

  // =============================================================================================
  console.log('# rumble');
  await sleep(60); h.clear();
  r = await page.evaluate(async () => {
    const L = App.controllerLink, n0 = SLControllerLink.sent().length, ret = [];
    for (let i = 0; i < 20; i++) ret.push(L.rumble('l', 30 + i, 0.2 + i * 0.01));
    await new Promise(r => setTimeout(r, 150));
    return { ret, sent: SLControllerLink.sent().slice(n0).filter(e => e.m.t === 'rumble') };
  });
  await h.wait(() => h.got('rumble').length >= 2, 2000);
  ok(r.ret.every(x => x === true) && r.sent.length === 2 && h.got('rumble').length === 2, '20 rumbles on one side in one go = 2 messages (the first, and one for the rest)');
  ok(J(h.got('rumble').map(e => e.m)) === J([{ t: 'rumble', side: 'l', ms: 30, amp: 0.2 }, { t: 'rumble', side: 'l', ms: 49, amp: 0.39 }]), 'the rest come as one: the longest and the strongest of them: ' + J(h.got('rumble').map(e => e.m)));
  ok(r.sent[1].at - r.sent[0].at >= 15, 'and at least 15 ms after the first (' + (r.sent[1].at - r.sent[0].at).toFixed(1) + ' ms)');
  h.clear();
  r = await page.evaluate(async () => {
    const L = App.controllerLink, n0 = SLControllerLink.sent().length, t0 = performance.now(); let calls = 0;
    await new Promise(done => { const iv = setInterval(() => { L.rumble('both', 20, 0.5); L.rumble('l', 25, 0.6); calls += 2; if (performance.now() - t0 > 300) { clearInterval(iv); done(); } }, 2); });
    await new Promise(r => setTimeout(r, 80));
    return { calls, sent: SLControllerLink.sent().slice(n0).filter(e => e.m.t === 'rumble') };
  });
  const sideTimes = sd => r.sent.filter(e => e.m.side === sd || e.m.side === 'both').map(e => e.at);
  const gaps = sd => sideTimes(sd).slice(1).map((t, i) => t - sideTimes(sd)[i]);
  // (how many calls fit into 0.3 s is the machine's business; the 15 ms are the module's)
  ok(r.calls >= 16 && ['l', 'r'].every(sd => sideTimes(sd).length >= 3 && sideTimes(sd).length <= 24 && sideTimes(sd).length < r.calls / 2 && gaps(sd).every(g => g >= 15)),
    r.calls + ' rumbles in 0.3 s: each side gets one message per 15 ms at most (left ' + sideTimes('l').length + ', right ' + sideTimes('r').length + ', smallest gap ' + Math.min.apply(null, gaps('l').concat(gaps('r'))).toFixed(1) + ' ms)');
  await h.wait(() => h.got('rumble').length === r.sent.length, 2000);
  ok(h.got('rumble').length === r.sent.length && h.got('rumble').every(e => e.m.t === 'rumble' && ['l', 'r', 'both'].includes(e.m.side) && Number.isInteger(e.m.ms) && e.m.amp >= 0 && e.m.amp <= 1), 'the helper got exactly those, well formed');
  h.clear();
  r = await page.evaluate(async () => {
    const L = App.controllerLink, wait = () => new Promise(r => setTimeout(r, 25)), out = [];
    await wait();
    for (const a of [['l', 99999, 7], ['r', -5, 0.5], ['x', 10.6, 0.33333], [], ['both', 50, 'abc'], ['left', 12, 0.25]]) { out.push(L.rumble.apply(null, a)); await wait(); }
    return out;
  });
  await h.wait(() => h.got('rumble').length >= 6, 2000);
  ok(J(h.got('rumble').map(e => e.m)) === J([{ t: 'rumble', side: 'l', ms: 2000, amp: 1 }, { t: 'rumble', side: 'r', ms: 0, amp: 0 }, { t: 'rumble', side: 'both', ms: 11, amp: 0.333 }, { t: 'rumble', side: 'both', ms: 30, amp: 0.5 },
    { t: 'rumble', side: 'both', ms: 0, amp: 0 }, { t: 'rumble', side: 'l', ms: 12, amp: 0.25 }]), 'clamped: 2 s at most, amp 0..1, whole ms, 0 = stop, an unknown side = both: ' + J(h.got('rumble').map(e => [e.m.side, e.m.ms, e.m.amp])));
  h.clear();
  r = await page.evaluate(async () => { const L = App.controllerLink, wait = () => new Promise(r => setTimeout(r, 25)), out = []; await wait(); for (const a of [[127], [20], [0], [64, 'l']]) { out.push(L.hit.apply(null, a)); await wait(); } return out; });
  await h.wait(() => h.got('rumble').length >= 3, 2000);
  const hits = h.got('rumble').map(e => e.m);
  ok(J(r) === J([true, true, false, true]) && hits.length === 3 && hits[0].side === 'both' && hits[2].side === 'l', 'hit(vel) = one small tick (both sides unless told), hit(0) = none');
  ok(hits[0].amp > hits[1].amp && hits[0].ms > hits[1].ms && hits.every(x => x.ms >= 5 && x.ms <= 40 && x.amp > 0 && x.amp <= 1), 'a harder hit ticks stronger and a little longer: ' + J(hits.map(x => [x.ms, x.amp])));

  // =============================================================================================
  console.log('# quiet');
  await sleep(40); h.clear();
  r = await page.evaluate(() => { const L = App.controllerLink; return [L.quiet(true), L.quiet(true), L.quiet(1), L.state().quiet]; });
  await h.wait(() => h.got('quiet').length >= 1, 2000); await sleep(120);
  ok(J(h.got('quiet').map(e => e.m)) === J([{ t: 'quiet', on: true }]) && J(r) === J([true, false, false, true]), 'quiet(true) three times = one {"t":"quiet","on":true}');
  r = await page.evaluate(() => { const L = App.controllerLink; return [L.quiet(false), L.quiet(false), L.state().quiet]; });
  await h.wait(() => h.got('quiet').length >= 2, 2000); await sleep(120);
  ok(J(h.got('quiet').map(e => e.m.on)) === J([true, false]) && J(r) === J([true, false, false]), 'quiet(false) twice = one off');
  await page.evaluate(() => App.controllerLink.quiet(true));
  await h.wait(() => h.got('quiet').length >= 3, 2000);
  h.clear();
  h.setConn('none'); await until(page, () => App.controllerLink.state().conn === 'none');
  await sleep(120);
  const atNone = h.got('quiet').length;
  h.setConn('wireless'); await until(page, () => App.controllerLink.state().conn === 'wireless');
  await h.wait(() => h.got('quiet').length >= 1, 2000); await sleep(120);
  ok(atNone === 0 && J(h.got('quiet').map(e => e.m)) === J([{ t: 'quiet', on: true }]), 'a controller that comes back (here: now wireless) is a new one to Steam: the quiet the tab asked for is asked again, once');
  h.setConn('usb'); await until(page, () => App.controllerLink.state().conn === 'usb');
  await h.wait(() => h.got('quiet').length >= 2, 2000);
  await sleep(60); h.clear();
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await h.wait(() => h.got('quiet').length >= 1, 2000);
  const leaving = h.got('quiet').map(e => e.m.on);
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await h.wait(() => h.got('quiet').length >= 2, 2000); await sleep(100);
  ok(J(leaving) === J([false]) && J(h.got('quiet').map(e => e.m.on)) === J([false, true]), 'the page leaving (pagehide) gives the controller back to Steam; brought back from the back/forward cache it asks again: ' + J(h.got('quiet').map(e => e.m.on)));

  // =============================================================================================
  console.log('# the helper goes away and comes back');
  ok(await wire(h, page, [F({}, 1000), F({ b: ['A', 'QA', 'LSTICK_TOUCH', 'RPAD_TOUCH'], lt: 0.9, lx: 30000, rpx: 9000, rpp: 2000 }), F({ b: ['A', 'QA', 'LSTICK_TOUCH', 'RPAD_TOUCH'], lt: 0.9, lx: 30000, rpx: 9000, rpp: 2000 })]), 'a pad, a trigger, the shift, a stick and a trackpad are held');
  m = await mark(page);
  const port = h.port;
  await h.stop();
  ok(await reasonIs(page, 'lost'), "the helper quits: 'ctl:link' not linked, reason lost");
  const down = await page.evaluate(n => window.__ev.slice(n).map(e => [e[0], e[1], e[2]]), m);
  const downT = down.filter(e => e[0] === 'link')[0][2];
  const rel = down.map(e => e[0] === 'pad' ? 'pad' + e[1].pad + (e[1].on ? '+' : '-') : e[0] === 'btn' ? e[1].name + (e[1].on ? '+' : '-') : e[0] === 'press' ? 'press' + e[1].amt : e[0] === 'link' ? 'link:' + e[1].linked + ':' + e[1].conn + ':' + e[1].reason : e[0] + ':' + e[1].side + ':' + e[1].touch + ':' + e[1].x);
  ok(['pad1-', 'pad7-', 'press0', 'qa-', 'stick:l:false:0', 'touchpad:r:false:0'].every(x => rel.includes(x)) && rel[rel.length - 1] === 'link:false:none:lost' && rel.length === 7,
    'everything held is let go first (no stuck note), then the link event: ' + rel.join(' '));
  s = await st(page);
  ok(!s.linked && s.conn === 'none' && s.wanted && /Looking for it again/.test(s.text) && s.retryIn === 1000, 'state(): not linked, still wanted, next look in 1 s: ' + s.text);
  h.clear();
  const openedBefore = h.opened;
  m = await mark(page);
  await h.start(port);
  ok(await linkedNow(page, 10000), 'the helper starts again on the same port: the page links by itself');
  const up = await page.evaluate(n => window.__ev.slice(n).filter(e => e[0] === 'link').map(e => [e[1], e[2]]), m);
  const upL = up.filter(e => e[0].linked);
  // (a machine too slow to restart the fake inside the first second sees one 'no-helper' before it)
  ok(upL.length === 1 && upL[0][0].conn === 'usb' && up.every(e => e[0].linked || e[0].reason === 'no-helper') && upL[0][1] - downT >= 950 && upL[0][1] - downT < 9000, "'ctl:link' linked again, " + Math.round(upL.length ? upL[0][1] - downT : -1) + ' ms after the loss (the first look is 1 s later)');
  await h.wait(() => h.got('quiet').length >= 1, 2000); await sleep(150);
  ok(h.opened === openedBefore + 1 && J(noPing(h)) === J([{ t: 'quiet', on: true }]), 'the new helper is told the quiet the tab had asked for, once, and nothing else');
  r = await sim(page, [F({}, 500), F({ b: ['A'] }), F({})]);
  ok(J(only(r, 'pad').map(e => e.pad + (e.on ? '+' : '-'))) === J(['7+', '7-']), 'and it plays again from a controller at rest');

  // =============================================================================================
  console.log('# disconnect');
  h.clear(); m = await mark(page);
  const wsBefore = await page.evaluate(() => window.__ws.length);
  await page.evaluate(() => App.controllerLink.disconnect());
  await h.wait(() => h.clients.length === 0, 3000);
  ok(J(noPing(h)) === J([{ t: 'quiet', on: false }]) && h.lastClose && h.lastClose.clean, 'disconnect() tells the helper quiet off first, then closes the socket cleanly');
  ev = only(await since(page, m), 'link');
  s = await st(page);
  ok(J(ev) === J([{ linked: false, conn: 'none', reason: 'off' }]) && !s.wanted && !s.linked && !s.quiet && s.text === 'Controller Link is off.', "'ctl:link' not linked, reason off; nothing is wanted any more");
  await sleep(1300);
  ok(h.opened === openedBefore + 1 && (await page.evaluate(() => window.__ws.length)) === wsBefore, 'and it does not come back by itself');
  h.clear();
  await page.evaluate(() => App.controllerLink.connect());
  ok(await linkedNow(page), 'connect() again links again');
  await sleep(150);
  const quietAfter = noPing(h).length;
  await page.evaluate(() => App.controllerLink.disconnect());
  await h.wait(() => h.clients.length === 0, 3000);
  ok(quietAfter === 0 && J(noPing(h)) === J([{ t: 'quiet', on: false }]), 'a new link does not bring the old quiet back (the tab decides); disconnect() still says quiet off first');
  const loud = A.cons.filter(c => /bus:ctl|controllerlink\.js/i.test(c));
  ok(A.errs.length === 0 && loud.length === 0, 'no page errors, and no listener of a ctl: event threw' + (A.errs.length || loud.length ? ': ' + A.errs.concat(loud).join(' | ') : ''));
  await A.ctx.close();

  // =============================================================================================
  console.log('# no helper: looking again, and a hidden page');
  const dead = await freePort();
  const B = await newPage(browser, { cfg: { url: 'ws://127.0.0.1:' + dead, backoff: [100, 200, 500, 900], helloMs: 400, pingMs: 150, askMs: 200 } });
  const pb = B.page;
  const tryTimes = () => pb.evaluate(port => window.__ws.filter(w => w.url.indexOf(':' + port) > 0).map(w => w.at), dead);
  const toast0 = await toastNow(pb);
  m = await mark(pb);
  await pb.evaluate(() => App.controllerLink.connect());
  ok(await reasonIs(pb, 'no-helper'), "no helper on the port: state().reason is 'no-helper'");
  s = await st(pb);
  ok(!s.linked && s.conn === 'none' && s.wanted && /not running/.test(s.text), 'state(): not linked, still wanted: ' + s.text);
  await until(pb, port => window.__ws.filter(w => w.url.indexOf(':' + port) > 0).length >= 6, dead, 8000);
  let tt = (await tryTimes()).slice(0, 6);
  const g = tt.slice(1).map((t, i) => Math.round(t - tt[i]));
  ok(g.length === 5 && [100, 200, 500, 900, 900].every((b, i) => g[i] >= b - 3 && g[i] <= b + 450), 'it looks again after each step of the list, then keeps to the last: ' + g.join(', ') + ' ms (set to 100, 200, 500, 900 for the test)');
  ev = only(await since(pb, m), 'link');
  ok(J(ev.map(e => e.reason)) === J(['connecting', 'no-helper']), "'ctl:link' said it once (connecting, no-helper), not on every try: " + J(ev.map(e => e.reason)));
  await hide(pb, true);
  const nHidden = (await tryTimes()).length;
  s = await st(pb);
  await sleep(2000);
  const nLater = (await tryTimes()).length;
  ok(nLater === nHidden && s.retryIn === null, 'a hidden page stops looking: no try in 2 s (' + nHidden + ' before, ' + nLater + ' after)');
  await hide(pb, false);
  await until(pb, ([port, n]) => window.__ws.filter(w => w.url.indexOf(':' + port) > 0).length >= n + 2, [dead, nLater], 5000);
  tt = await tryTimes();
  const shownAt = await pb.evaluate(() => performance.now());
  ok(tt.length >= nLater + 2 && tt[nLater + 1] - tt[nLater] >= 97 && tt[nLater + 1] - tt[nLater] <= 700, 'shown again: it looks at once, then from the first step again (' + Math.round(tt[nLater + 1] - tt[nLater]) + ' ms)');
  r = await pb.evaluate(async () => {
    const L = App.controllerLink, t0 = performance.now();
    while (L.state().retryIn !== 900 && performance.now() - t0 < 8000) await new Promise(done => setTimeout(done, 15));   // a long step is waiting
    const n = window.__ws.length, waiting = L.state().retryIn;
    window.dispatchEvent(new Event('focus'));
    const opened = window.__ws.length - n, after = L.state().retryIn;
    window.dispatchEvent(new Event('focus'));                           // again, while that try is under way: nothing more
    return { waiting, opened, after, twice: window.__ws.length - n };
  });
  ok(r.waiting === 900 && r.opened === 1 && r.after === null && r.twice === 1, 'back in the window (Controller Link was just started in another one): it looks at once instead of waiting out the step, and only once');
  tt = await tryTimes();
  const toast1 = await toastNow(pb);
  ok(toast1.n === toast0.n, 'no toast: connect() was not a pressed button');
  const noise = B.cons.filter(c => !/WebSocket connection to 'ws:\/\/127\.0\.0\.1:\d+\/' failed/.test(c) && /controller|ctl:|Controller Link/i.test(c));
  const lines = B.cons.filter(c => /WebSocket connection to 'ws:\/\/127\.0\.0\.1:\d+\/' failed/.test(c)).length;
  ok(noise.length === 0 && lines <= tt.length + 1, 'the console holds only the browser\'s own line per failed try (' + lines + '), nothing from the module' + (noise.length ? ': ' + noise.join(' | ') : ''));
  ok(B.errs.length === 0, 'no page errors' + (B.errs.length ? ': ' + B.errs.join(' | ') : ''));
  await B.ctx.close();

  // =============================================================================================
  console.log('# a pressed Connect, a helper that starts later, ping, no hello');
  const dead2 = await freePort();
  const C = await newPage(browser, { cfg: { backoff: [150, 300, 600], helloMs: 400, pingMs: 150, askMs: 200, clockMs: 300 } });
  const pc = C.page;
  await pc.evaluate(u => { App.controllerLink.url = u; }, 'ws://127.0.0.1:' + dead2);
  const t0 = await toastNow(pc);
  await pc.evaluate(() => App.controllerLink.connect(true));
  ok(await reasonIs(pc, 'no-helper'), 'the user presses Connect, no helper there');
  await until(pc, n => (App.toast.n || 0) > n, t0.n, 3000);
  await sleep(700);
  const t1 = await toastNow(pc);
  ok(t1.n === t0.n + 1 && /Controller Link is not running/.test(t1.text), 'one toast says so, and the tries after it say nothing more: "' + t1.text + '"');
  const h2 = link.make({ conn: 'wireless' });
  await h2.start(dead2);
  ok(await linkedNow(pc, 15000), 'Controller Link starts later: the page links by itself');
  s = await st(pc);
  ok(s.conn === 'wireless' && /wireless/.test(s.text), 'state(): linked, wireless: ' + s.text);
  ok(await h2.wait(() => h2.got('ping').length >= 2, 3000) && noPing(h2).length === 0, 'while linked it sends {"t":"ping"} (every 5 s; 150 ms in this test) and nothing else');
  h2.raw('not json'); h2.raw('[1,2]'); h2.send({ t: 'pong' }); h2.send({ t: 'later-version-thing', x: 1 }); h2.raw('null'); h2.raw('"hello"');
  const c0 = performance.now();
  m = await mark(pc);
  ok(await wire(h2, pc, [F({}, 1000), F({ b: ['X'] }), F({})]) && (await st(pc)).linked && only(await since(pc, m), 'pad').length === 2, 'junk and unknown messages from the helper are ignored, and it plays on');
  r = await pc.evaluate(() => SLControllerLink.log().map(e => e[1]).filter(x => /the helper said something else/.test(x)));
  ok(r.length === 2 && r.some(x => /later-version-thing/.test(x)) && !r.some(x => /pong/.test(x)), "what it did not understand is kept in the hook's log(); an answer to ping is not worth a line: " + J(r));
  m = await mark(pc);
  h2.binary(F({ b: ['B'] })); h2.binary(F({}));
  await until(pc, ts => SLControllerLink.state().frame.ts === ts, TS, 3000);
  ok(J(only(await since(pc, m), 'pad').map(e => e.pad + (e.on ? '+' : '-'))) === J(['8+', '8-']), 'a helper that sends its JSON in binary frames (the wrong frame type) is read all the same');
  // the helper's clock against the page's: this helper counts ms (the frame below comes as much later as its ts says)
  const clock0 = await pc.evaluate(() => App.controllerLink.state().clock);
  await sleep(700);
  await wire(h2, pc, [F({ b: ['LSTICK_TOUCH'] }, Math.round(performance.now() - c0))]);
  r = await pc.evaluate(() => ({ clock: App.controllerLink.state().clock, log: SLControllerLink.log().filter(e => /clock/.test(e[1])).length }));
  ok(clock0 === null && r.clock > 0.5 && r.clock < 2 && r.log === 0, "state().clock: the helper's clock runs like the page's (" + r.clock + ' of 1; measured once frames are far enough apart)');
  await pc.evaluate(() => App.controllerLink.connect(true));        // pressed while linked: there is nothing to say, now or later
  await h2.stop();
  ok(await reasonIs(pc, 'lost'), 'the helper stops');
  ok(await reasonIs(pc, 'no-helper', 15000) && (await toastNow(pc)).n === t1.n, "it is looked for again and not found: reason 'no-helper', and no toast (the Connect pressed while it was linked does not count)");
  const silent = link.make({ hello: false });
  await silent.start(dead2);
  await pc.evaluate(() => App.controllerLink.connect(true));        // the user presses Connect again
  ok(await reasonIs(pc, 'no-hello', 15000), "something answers on the port but says nothing: reason 'no-hello'");
  const silentOpened = silent.opened;
  await sleep(1300);
  const t2 = await toastNow(pc);
  s = await st(pc);
  ok(t2.n === t1.n + 1 && /does not say hello/.test(t2.text) && /does not say hello/.test(s.text), 'that pressed Connect gets its one toast: "' + t2.text + '"');
  ok(silent.opened === silentOpened && silent.clients.length === 1 && s.retryIn === null && !s.linked, 'the page keeps that socket and listens (no connecting again and again): ' + silent.opened + ' socket');
  ok(await silent.wait(() => silent.got('ping').length >= 1, 3000), 'and keeps saying {"t":"ping"} on it');
  await pc.evaluate(() => App.controllerLink.connect(true));        // Connect pressed once more, while that is how things stand
  const t3 = await toastNow(pc);
  await sleep(400);
  ok(t3.n === t2.n + 1 && /does not say hello/.test(t3.text) && (await toastNow(pc)).n === t3.n && silent.opened === silentOpened && silent.clients.length === 1, 'Connect pressed again while it stands like that: told again at once, and the socket stays (still ' + silent.clients.length + ')');
  // a helper that skips its hello but sends state still counts
  m = await mark(pc);
  silent.state({ b: ['Y'], ts: tick(1000) });
  ok(await linkedNow(pc, 5000), 'its first state frame links it: a helper that skips hello still plays');
  await until(pc, n => window.__ev.slice(n).some(e => e[0] === 'pad'), m, 3000);
  ev = await since(pc, m);
  s = await st(pc);
  ok(s.linked && s.conn === 'none' && J(ev.map(e => e[0] === 'link' ? 'link:' + e[1].linked + ':' + e[1].conn : e[0] + ':' + e[1].pad + (e[1].on ? '+' : '-'))) === J(['link:true:none', 'pad:6+']), 'linked (how the controller is connected is not known yet), and that frame already plays: ' + J(ev.map(e => e[0])));
  silent.send({ t: 'hello', v: 1, conn: 'usb' });
  ok(await until(pc, () => App.controllerLink.state().conn === 'usb', null, 3000), 'a hello that comes late is taken: the controller is on USB');
  // this one counts something else than ms (a thousand counts per ms): reported, and tune.tsMs is the cure
  await sleep(500);
  silent.state({ b: ['Y', 'RSTICK_TOUCH'], ts: tick(700000) });
  await until(pc, () => App.controllerLink.state().clock !== null, null, 3000);
  r = await pc.evaluate(() => ({ clock: App.controllerLink.state().clock, log: SLControllerLink.log().filter(e => /does not count ms/.test(e[1])).length }));
  ok(r.clock > 100 && r.log === 1, "a helper whose clock does not count ms is noticed: state().clock " + Math.round(r.clock) + ", and the hook's log() says so once");
  await pc.evaluate(() => App.controllerLink.disconnect());
  await silent.stop();
  // a socket that hangs while connecting, on a page served from this PC: Chrome asks nothing here
  const hung = [], stall = net.createServer(sock => { hung.push(sock); sock.on('error', () => {}); });
  await new Promise(r2 => stall.listen(0, '127.0.0.1', r2));
  await pc.evaluate(u => { navigator.permissions.query = () => Promise.resolve({ state: 'prompt' }); App.controllerLink.url = u; App.controllerLink.connect(); }, 'ws://127.0.0.1:' + stall.address().port);
  await sleep(700);
  s = await st(pc);
  ok(s.reason === 'connecting' && hung.length === 1, "a slow connect on a local page is just 'connecting' (never 'Chrome is asking')");
  await pc.evaluate(() => App.controllerLink.disconnect());
  hung.forEach(x => x.destroy()); await new Promise(r2 => stall.close(r2));
  ok(C.errs.length === 0, 'no page errors' + (C.errs.length ? ': ' + C.errs.join(' | ') : ''));
  await C.ctx.close();

  // =============================================================================================
  console.log('# the test hook: a link without a socket (for the Beat Pad suite)');
  const S = await newPage(browser, {});
  const ps = S.page;
  r = await ps.evaluate(() => {
    const L = App.controllerLink, H = SLControllerLink, out = {};
    App.on('ctl:link', d => { if (d.linked) L.quiet(true); });          // the way a tab asks: quiet as soon as the link is up
    H.simulate({ t: 'hello', v: 1, conn: 'wireless' });
    out.state = [L.state().linked, L.state().conn, L.state().v, L.state().quiet];
    L.connect(); L.connect(true);
    out.ws = window.__ws.length;
    out.rumble = L.rumble('r', 40, 0.5);
    out.sent = H.sent().map(e => e.m);
    H.simulate(JSON.stringify({ t: 'conn', conn: 'usb' }));
    out.sent2 = H.sent().map(e => e.m).slice(out.sent.length);
    out.link = window.__ev.filter(e => e[0] === 'link').map(e => e[1].linked + ':' + e[1].conn);
    return out;
  });
  ok(J(r.state) === J([true, 'wireless', 1, true]) && r.ws === 0 && J(r.link) === J(['true:wireless', 'true:usb']), 'simulate(hello) with no socket open stands in for the helper: linked, and connect() opens nothing');
  ok(r.rumble === true && J(r.sent) === J([{ t: 'quiet', on: true }, { t: 'rumble', side: 'r', ms: 40, amp: 0.5 }]), "what would go to the helper is kept in sent(); a 'ctl:link' listener that asks for quiet gets it said once, not twice: " + J(r.sent));
  ok(J(r.sent2) === J([{ t: 'quiet', on: true }]), 'and once more when the controller comes back another way (simulate takes JSON text too): ' + J(r.sent2));
  r = await ps.evaluate(() => {
    const H = SLControllerLink, L = App.controllerLink;
    H.simulate({ t: 'conn', conn: 'pigeon' });
    const conn = L.state().conn;
    H.simulate({ t: 'battery', pct: 80 });
    H.simulate({ t: 'conn', conn: 'wireless' });
    return { conn, back: L.state().conn, log: H.log().map(e => e[1]).filter(x => /the helper said/.test(x)) };
  });
  ok(r.conn === 'none' && r.back === 'wireless' && r.log.length === 2 && /"pigeon"/.test(r.log[0]) && /battery/.test(r.log[1]), "a word for the connection that is not in the spec reads as 'none', a message that is not in the spec is ignored; both are kept in the hook's log(): " + J(r.log));
  r = await ps.evaluate(() => { const H = SLControllerLink, L = App.controllerLink; H.simulate({ t: 'hello', v: 2, conn: 'wireless' }); const x = L.state(); return { v: x.v, linked: x.linked, log: H.log().map(e => e[1]).filter(q => /speaks protocol/.test(q)) }; });
  ok(r.v === 2 && r.linked && r.log.length === 1, "a helper that names another protocol number is listened to all the same, and the hook's log() says so: " + J(r.log));
  // the helper's clock must be fine enough to time a pull: frames that carry the ts of the frame before are counted
  const fine = [], coarse = [];
  for (let i = 0; i < 400; i++) fine.push(F({ b: ['LSTICK_TOUCH'], lx: 20000 + (i % 2) * 1000 }));
  for (let i = 0; i < 400; i++) { if (i % 4 === 0) tick(16); coarse.push(link.frame({ b: ['LSTICK_TOUCH'], lx: 20000 + (i % 2) * 1000, ts: TS })); }
  const rest = F({}, 20);
  r = await ps.evaluate(([fine, coarse, rest]) => {
    const H = SLControllerLink, n = () => H.log().filter(e => /clock is coarse/.test(e[1])).length, n0 = n();
    H.reset(); H.simulate({ t: 'hello', v: 1, conn: 'usb' });
    fine.forEach(f => H.simulate(f));
    const afterFine = n() - n0;
    H.reset(); H.simulate({ t: 'hello', v: 1, conn: 'usb' });
    coarse.forEach(f => H.simulate(f)); coarse.forEach(f => H.simulate(f));
    const afterCoarse = n() - n0, text = H.log().map(e => e[1]).filter(x => /clock is coarse/.test(x)).pop();
    H.simulate(rest);
    return { afterFine, afterCoarse, text };
  }, [fine, coarse, rest]);
  ok(r.afterFine === 0 && r.afterCoarse === 1 && /300 of 400/.test(r.text), "a helper whose clock stands still between readings (a 16 ms tick) is noticed in the hook's log(), once; a ms clock is not: \"" + r.text + '"');
  // a listener that lets go of everything in the middle of a frame
  m = await mark(ps);
  r = await ps.evaluate(fs => {
    const L = App.controllerLink, H = SLControllerLink;
    let once = true;
    App.on('ctl:btn', d => { if (d.name === 'view' && d.on && once) { once = false; L.disconnect(); } });
    fs.forEach(f => H.simulate(f));
    const x = L.state();
    return { st: [x.linked, x.wanted, x.reason], sent: H.sent().map(e => e.m).slice(-1) };
  }, [F({}, 1000), F({ b: ['QA'] }), F({ b: ['QA', 'VIEW', 'A', 'LSTICK_TOUCH'], lt: 0.9, lx: 30000 })]);
  await sleep(80);
  ev = (await since(ps, m)).map(e => e[0] === 'link' ? 'link:' + e[1].linked + ':' + e[1].reason : e[0] + ':' + (e[1].name || e[1].pad || e[1].side) + (e[1].on === true ? '+' : e[1].on === false ? '-' : ''));
  ok(J(ev) === J(['btn:qa+', 'btn:view+', 'btn:qa-', 'btn:view-', 'link:false:off']) && J(r.st) === J([false, false, 'off']) && J(r.sent) === J([{ t: 'quiet', on: false }]),
    'a listener that calls disconnect() in the middle of a frame (View pressed with A, LT and a stick): the rest of the frame is dropped, nothing is pressed after the release: ' + ev.join(' '));
  // a listener that changes what it was given
  r = await ps.evaluate(fs => {
    const H = SLControllerLink;
    H.reset();
    H.simulate({ t: 'hello', v: 1, conn: 'usb' });
    window.__mine = true;
    App.on('ctl:stick', d => { if (window.__mine) { d.x = 99; d.touch = 'mine now'; } }, true);   // first in line: it runs before the suite's own listener
    const n = window.__ev.length;
    fs.forEach(f => H.simulate(f));
    window.__mine = false;
    return window.__ev.slice(n).filter(e => e[0] === 'stick').map(e => e[1].x);
  }, [F({ b: ['LSTICK_TOUCH'], lx: 20000 }, 1000), F({ b: ['LSTICK_TOUCH'], lx: 20000 }, 20), F({ b: ['LSTICK_TOUCH'], lx: 20000 }, 20), F({ b: ['LSTICK_TOUCH'], lx: 32767 }, 20)]);
  ok(J(r) === J([99, 99]), 'a listener that changes what it was given changes only its own copy: the same stick value is still said once (' + r.length + ' events for 2 values)');
  r = await ps.evaluate(() => {
    const H = SLControllerLink, L = App.controllerLink, n = window.__ev.length;
    L.btnVel = 50; L.tune.thinMs = 99; L.rumble('l', 10, 0.5);
    H.reset();
    const x = L.state(), e = window.__ev.slice(n).map(e => [e[0], e[1]]);
    return { last: e[e.length - 1], stick: e.filter(q => q[0] === 'stick').map(q => [q[1].x, q[1].touch]), s: [x.linked, x.conn, x.wanted, x.reason, x.last, x.quiet, x.v], sent: H.sent().length, btnVel: L.btnVel, thin: L.tune.thinMs };
  });
  ok(J(r.last) === J(['link', { linked: false, conn: 'none', reason: null }]) && J(r.s) === J([false, 'none', false, null, null, false, null]) && r.sent === 0 && r.btnVel === 100 && r.thin === 16 && J(r.stick) === J([[0, false]]),
    'reset() = as after boot: the held stick is let go, not linked, nothing wanted, the numbers back at their defaults');
  ok(S.errs.length === 0, 'no page errors' + (S.errs.length ? ': ' + S.errs.join(' | ') : ''));
  await S.ctx.close();

  // =============================================================================================
  // The live site is https and not on this PC. The files come from the disk (no request leaves:
  // everything else is refused, and what the browser asks by itself ends in a local dead end).
  console.log('# the live site (https) reaches ws://127.0.0.1');
  const LIVE = 'https://mreindl118-boop.github.io/GuitarPak/';
  const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.mp3': 'audio/mpeg' };
  const sunk = [], sink = net.createServer(sock => { sock.once('data', d => { sunk.push(String(d).split('\r\n')[0]); sock.end('HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\nConnection: close\r\n\r\n'); }); sock.on('error', () => {}); });
  await new Promise(r2 => sink.listen(0, '127.0.0.1', r2));
  async function livePage(base, grant) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block', proxy: { server: 'http://127.0.0.1:' + sink.address().port, bypass: '127.0.0.1' } });
    let granted = false;
    if (grant) { try { await ctx.grantPermissions(['local-network-access'], { origin: new URL(base).origin }); granted = true; } catch (e) { granted = false; } }
    await ctx.route('**/*', route => {
      const url = route.request().url();
      if (url.indexOf(base) !== 0) return route.abort();
      const file = path.join(env.ROOT, decodeURIComponent(new URL(url).pathname.slice(new URL(base).pathname.length)));
      if (file.indexOf(env.ROOT) !== 0 || !fs.existsSync(file) || !fs.statSync(file).isFile()) return route.fulfill({ status: 404, body: 'not found' });
      return route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
    });
    await ctx.addInitScript(stored => {
      ['help.seen', 'help.done', 'qz.landed'].forEach(k => localStorage.setItem('guitarlab.' + k, 'true'));
      localStorage.setItem('guitarlab.bp.linkUrl', JSON.stringify(stored));
      window.SL_CTL_CONFIG = { backoff: [300, 600], askMs: 200 };
    }, h.url);
    const p = await ctx.newPage(), errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.goto(base + 'gear.html');
    await ready(p, base);
    return { ctx, page: p, errs, granted };
  }
  const D = await livePage(LIVE, true);
  const pd = D.page;
  r = await pd.evaluate(() => { const L = App.controllerLink, out = { origin: location.origin, secure: window.isSecureContext, stored: App.store.get('bp.linkUrl', ''), url: L.url, set: [] };
    ['ws://example.com:4596', 'wss://127.0.0.1:4596', 'http://127.0.0.1:4596', 'ws://127.0.0.1.evil.example:4596', 'ws://localhost:5000', 'ws://127.0.0.1:4600/'].forEach(u => { L.url = u; out.set.push(L.url); }); L.url = null; out.back = L.url; return out; });
  ok(r.origin === 'https://mreindl118-boop.github.io' && r.secure, 'the page is on the live origin, https: ' + r.origin);
  ok(r.stored === h.url && r.url === 'ws://127.0.0.1:4596', 'off localhost a stored address is not used: the live site always asks ws://127.0.0.1:4596');
  ok(J(r.set) === J(['ws://127.0.0.1:4596', 'ws://127.0.0.1:4596', 'ws://127.0.0.1:4596', 'ws://127.0.0.1:4596', 'ws://localhost:5000', 'ws://127.0.0.1:4600/']) && r.back === 'ws://127.0.0.1:4596', 'App.controllerLink.url takes an address on this PC only (ws://127.0.0.1 or localhost), anything else = the default');
  const before = h.opened;
  await pd.evaluate(u => { App.controllerLink.url = u; App.controllerLink.connect(true); }, h.url);
  const liveLinked = await linkedNow(pd, 6000);
  s = await st(pd);
  if (liveLinked) {
    ok(h.opened === before + 1 && h.origins[h.origins.length - 1] === 'https://mreindl118-boop.github.io', 'with Local network access allowed, the https page links to ws://127.0.0.1 (no mixed-content block); the helper saw Origin ' + h.origins[h.origins.length - 1]);
    r = await sim(pd, [F({}, 1000), F({ b: ['A'] }), F({})]);
    ok(only(r, 'pad').length === 2, 'and it plays there');
    await pd.evaluate(() => App.controllerLink.disconnect());
    // nothing listening while Chrome's answer is still open (a first visit, the helper not started yet):
    // the look fails by itself, so this is not Chrome asking
    const deadD = await freePort(), tdA = await toastNow(pd);
    m = await mark(pd);
    await pd.evaluate(u => { window.__perm = 'prompt'; navigator.permissions.query = () => Promise.resolve({ state: window.__perm }); App.controllerLink.url = u; App.controllerLink.connect(true); }, 'ws://127.0.0.1:' + deadD);
    const sawNo = await reasonIs(pd, 'no-helper', 5000);
    await sleep(1200);                                                               // two more looks (0.3 s, 0.6 s)
    ev = only(await since(pd, m), 'link').map(e => e.reason); s = await st(pd);
    const tdB = await toastNow(pd);
    ok(sawNo && s.reason === 'no-helper' && ev.indexOf('asking') < 0 && /or Chrome has not been allowed/.test(s.text) && tdB.n === tdA.n + 1 && /or Chrome has not been allowed/.test(tdB.text),
      "nothing listening while Chrome's answer is still open: 'no-helper' (never 'asking'), and the text and the one toast name both: \"" + s.text + '"');
    await pd.evaluate(() => App.controllerLink.disconnect());
    // Chrome asking: a connect that hangs while the permission is not answered yet
    const hung2 = [], stall2 = net.createServer(sock => { hung2.push(sock); sock.on('error', () => {}); });
    await new Promise(r2 => stall2.listen(0, '127.0.0.1', r2));
    const td0 = await toastNow(pd);
    await pd.evaluate(u => { window.__perm = 'prompt'; navigator.permissions.query = () => Promise.resolve({ state: window.__perm }); App.controllerLink.url = u; App.controllerLink.connect(true); }, 'ws://127.0.0.1:' + stall2.address().port);
    ok(await reasonIs(pd, 'asking', 5000) && /Chrome is asking/.test((await st(pd)).text), "a connect that waits while Chrome's permission is unanswered: reason 'asking' (\"" + (await st(pd)).text + '")');
    // the question is closed without an answer: that try ends, and Chrome still says 'prompt'
    m = await mark(pd);
    const hungN = hung2.length;
    hung2.forEach(x => x.destroy());
    for (let t = 0; t < 100 && hung2.length === hungN; t++) await sleep(50);          // the next look arrives at the stalled port
    await sleep(500);                                                                // past askMs for that look
    ev = only(await since(pd, m), 'link'); s = await st(pd);
    const td1 = await toastNow(pd);
    ok(hung2.length === hungN + 1 && s.reason === 'asking' && ev.length === 0 && td1.n === td0.n,
      "Chrome's question closed without an answer: the page looks again and keeps saying that Chrome asks (never 'not running', no toast yet): " + J(ev.map(e => e.reason)));
    await pd.evaluate(() => { window.__perm = 'denied'; });
    hung2.forEach(x => x.destroy()); await new Promise(r2 => stall2.close(r2));
    ok(await reasonIs(pd, 'denied', 8000) && /Chrome blocked/.test((await st(pd)).text), "answered with Block: reason 'denied'");
    await sleep(1200);                                                               // two more looks (0.3 s, 0.6 s) find the same
    const td2 = await toastNow(pd);
    ok(td2.n === td0.n + 1 && /Chrome blocked soundLAB from Controller Link/.test(td2.text), 'and the Connect that was pressed gets its one toast now, with where to allow it (' + (td2.n - td0.n) + ' toast)');
    await pd.evaluate(() => App.controllerLink.disconnect());
  } else if (h.opened === before && (s.reason === 'denied' || s.reason === 'asking' || (s.reason === 'no-helper' && !D.granted))) {
    // not a mixed-content block (that is 'blocked'): Chrome's own permission stands in the way, and the helper saw nobody
    console.log('  SKIP this Chromium keeps the page from this PC and Playwright could not allow Local network access here (granted: ' + D.granted + ', reason ' + s.reason + ')');
  } else ok(false, 'the https page did not link: ' + J(s));
  ok(D.errs.length === 0, 'no page errors (live origin)' + (D.errs.length ? ': ' + D.errs.join(' | ') : ''));
  await D.ctx.close();
  // not allowed: Chromium blocks it (older ones have no such check and simply link)
  const E = await livePage(LIVE, false);
  const pe = E.page, te0 = await toastNow(pe);
  const seenE = h.opened;
  await pe.evaluate(u => { App.controllerLink.url = u; App.controllerLink.connect(true); }, h.url);
  await until(pe, () => { const x = App.controllerLink.state(); return x.linked || x.reason === 'denied' || x.reason === 'no-helper'; }, null, 8000);
  await sleep(1200);                                                                 // two more looks (0.3 s, 0.6 s): what it says now is where it stays
  s = await st(pe);
  const te1 = await toastNow(pe);
  const permE = await pe.evaluate(() => navigator.permissions.query({ name: 'loopback-network' }).then(x => x.state, () => navigator.permissions.query({ name: 'local-network-access' }).then(x => x.state, () => 'none')));
  if (s.linked) ok(true, 'this Chromium has no Local network access check: the https page simply links');
  else if (s.reason === 'asking') console.log('  SKIP Local network access not allowed: this Chromium keeps asking (nobody answers in a headless browser): "' + s.text + '"');
  else if (s.reason === 'denied') ok(te1.n === te0.n + 1 && /Chrome blocked soundLAB from Controller Link|has not been allowed/.test(te1.text) && /Local network access/.test(s.text) && h.opened === seenE,
    "Local network access not allowed: reason 'denied', the helper saw nobody, and the pressed Connect gets its one toast (\"" + te1.text.slice(0, 44) + '…")');
  // a Chromium that blocks without asking and leaves its answer open (the old headless one): the page
  // cannot tell that from a helper that is not running, and says both
  else ok(s.reason === 'no-helper' && permE === 'prompt' && h.opened === seenE && te1.n === te0.n + 1 && /or Chrome has not been allowed/.test(te1.text) && /or Chrome has not been allowed/.test(s.text),
    "Local network access blocked without a question (Chrome's answer still open: " + permE + "): reason 'no-helper', the text and the one toast say it may be Chrome: " + J([s.reason, s.text]));
  await pe.evaluate(() => App.controllerLink.disconnect());
  await E.ctx.close();
  // another site is turned away by the helper's Origin check
  const G = await livePage('https://gear.example/', true);
  const pg = G.page, refused0 = h.refused.length;
  await pg.evaluate(u => { App.controllerLink.url = u; App.controllerLink.connect(); }, h.url);
  await until(pg, () => { const x = App.controllerLink.state(); return x.reason === 'no-helper' || x.reason === 'denied'; }, null, 8000);
  s = await st(pg);
  if (h.refused.length === refused0 && (s.reason === 'denied' || s.reason === 'asking' || (s.reason === 'no-helper' && !G.granted))) console.log('  SKIP the Origin check from another site (this Chromium kept the page from this PC first: ' + s.reason + ')');
  else ok(!s.linked && s.reason === 'no-helper' && h.refused.length > refused0 && h.refused[h.refused.length - 1] === 'https://gear.example', 'a page from another site is refused by the helper (Origin ' + h.refused[h.refused.length - 1] + '): not linked');
  await G.ctx.close();
  // every request these contexts make off 127.0.0.1 goes through the proxy = the sink, which answers 502 and
  // forwards nothing; which hosts show up depends on the Chromium build (its own background services ask
  // their own hosts on some runners), so the check is that each one was a proxy request that ended here
  const sunkHosts = [...new Set(sunk.map(l => (l.match(/^(?:CONNECT ([^ ]+)|[A-Z]+ https?:\/\/([^/ ]+))/) || []).slice(1).find(Boolean) || '?'))];
  ok(sunk.every(l => /^(CONNECT [^ ]+:\d+|[A-Z]+ https?:\/\/[^ ]+) HTTP\/1\.[01]$/.test(l)), 'nothing left this machine: what the browser asked by itself ended in the local dead end (' + sunk.length + ': ' + sunkHosts.join(', ') + ')');
  await new Promise(r2 => sink.close(r2));

  await h.stop();
  await browser.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error('FAIL (crash)', e); process.exit(1); });
