// The helpers of the MODX Wave page's suites (modxwave, modxwave-side, modxlink): the page on a made-up MODX, a real
// mouse, and reading the MODX's memory. The MODX itself is tests/fake-modx.js.
const { chromium } = require('playwright');
const path = require('path');
const env = require('./env');
const W = require('../js/modx-wire');
const T = { fails: 0, checks: 0 };
function ok(c, msg) { T.checks++; if (c) console.log('  PASS', msg); else { T.fails++; console.log('  FAIL', msg); } }
const J = JSON.stringify, FAKE = path.join(__dirname, 'fake-modx.js');
const at = (id, p) => { const c = W.BY[id]; return c.whole ? c.key : W.partKey(p - 1, c.off); };
const OUT = 'MIDIOUT3 (U6MIDI Pro)', LUMI = 'ROLI LUMI Keys BLOCK';

const REST = async () => {
  const E = window.App && App.modx ? App.modx.wire.engine : null, end = performance.now() + 1500;
  for (let i = 0; i < 2; i++) await new Promise(r => requestAnimationFrame(r));
  while (E && performance.now() < end) { const q = E.queue(); if (!q.writes && !q.check) break; await new Promise(r => setTimeout(r, 8)); }
};

async function open(b, o) {
  o = o || {};
  const c = await b.newContext(Object.assign({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' }, o.context));
  if (o.block) await c.route(o.block, r => r.abort());
  await c.addInitScript({ path: FAKE });
  await c.addInitScript(o => {
    if (!sessionStorage.getItem('mw.seeded')) {
      sessionStorage.setItem('mw.seeded', '1');
      ['help.seen', 'help.done', 'qz.landed'].concat(o.fresh ? [] : ['midi.wanted']).forEach(k => localStorage.setItem('guitarlab.' + k, 'true'));
      const seed = Object.assign({ 'app.tab': 'modxwave', 'rig.keys': 'synth' }, o.seed); for (const k in seed) localStorage.setItem('guitarlab.' + k, JSON.stringify(seed[k]));
    }
    // a first visit: what this browser says when it is asked about MIDI ('prompt' = nobody has been asked yet)
    if (o.fresh && navigator.permissions) { const q = navigator.permissions.query.bind(navigator.permissions); navigator.permissions.query = d => d && d.name === 'midi' ? new Promise(r => setTimeout(() => r({ state: o.perm || 'prompt' }), o.late || 0)) : q(d); }
    if (o.nomidi) { navigator.requestMIDIAccess = undefined; return; }
    FakeModx.plug(FakeModx.create(Object.assign({ name: 'Test Sound', names: { 9: 'Bright Piano' } }, o.modx)), Object.assign({ lag: 0 }, o.rig));
    if (o.off) __modx.off = true;
  }, { fresh: o.fresh, perm: o.perm, late: o.late, seed: o.seed, modx: o.modx, rig: o.rig, nomidi: o.nomidi, off: o.off });
  const p = await c.newPage(); p.errs = [];
  // before anything is asked of the page: what was clicked or typed has been handled and painted, and what it wanted to
  // change in the MODX has gone out and is confirmed (a fixed wait of 60 ms is too short on a slow machine)
  const ask = p.evaluate.bind(p); p.evaluate = async (f, a) => { await ask(REST); return ask(f, a); };
  p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|favicon/.test(m.text())) p.errs.push(m.text()); });
  // SL_SLOW=6 node tests/modxlink.test.js: the page on a processor six times slower, as on a busy test machine
  if (+process.env.SL_SLOW > 1) await (await c.newCDPSession(p)).send('Emulation.setCPUThrottlingRate', { rate: +process.env.SL_SLOW });
  await p.goto(o.url || env.URL);
  return p;
}
const ready = p => p.evaluate(() => __till(() => App.modx.state() === 'ready' && App.modx.fresh(), 45000));
const val = (p, id, part) => p.evaluate(k => __modx.val(k), at(id, part));
const vals = (p, id) => p.evaluate(k => k.map(x => __modx.val(x)), [1, 2, 3].map(q => at(id, q)));
const mid = (p, s) => p.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; }, s);
const frame = p => p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
async function drag(p, from, dx, dy, o) {
  o = o || {}; const a = typeof from === 'string' ? await mid(p, from) : from, n = o.n || 8;
  await p.mouse.move(a.x, a.y); await p.mouse.down();
  for (let i = 1; i <= n; i++) await p.mouse.move(a.x + dx * i / n, a.y + dy * i / n);
  await frame(p); let seen = null; if (o.held) seen = await o.held();
  if (!o.keep) await p.mouse.up();
  await p.waitForTimeout(o.rest || 60); return seen;
}
const text = (p, s) => p.evaluate(s => { const e = document.querySelector(s); return e ? e.textContent.trim() : null; }, s);
const log = p => p.evaluate(() => __modx.log.splice(0));
const g = id => '.mw-grip[data-id="' + id + '"]';
// a suite: run(async b => { ... }) opens the browser, counts, closes and ends the process
function run(fn) {
  chromium.launch({ executablePath: env.CHROMIUM }).then(async b => {
    await fn(b); await b.close();
    console.log(T.fails ? T.fails + ' of ' + T.checks + ' FAILED' : 'ALL PASS (' + T.checks + ')'); process.exit(T.fails ? 1 : 0);
  }).catch(e => { console.log('CRASH', e.stack); process.exit(1); });
}
module.exports = { run, ok, open, ready, val, vals, mid, frame, drag, text, log, g, at, J, W, OUT, LUMI, env };
