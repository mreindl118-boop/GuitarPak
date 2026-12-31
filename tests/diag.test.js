// THE QUIET CRASH RECORD (js/diag.js) + ONE WEB MIDI ACCESS PER PAGE (stability pass, 2026-12-21).
// The owner's soundLAB "crashes constantly" and nobody could say why: nothing was kept. Now
// errors, promise rejections, bus listeners that throw, freezes and windows that did not close
// the normal way land in localStorage guitarlab.diag.log. And Chrome on Windows crashed in its
// own MIDI service twice (dangling raw_ptr, MidiServiceThread) while pages held more than one
// Web MIDI access: midi.js and the Helix page now share ONE requestMIDIAccess.
const { chromium } = require('playwright');
const env = require('./env');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: env.CHROMIUM });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(() => {
    ['help.seen', 'help.done', 'qz.landed'].forEach(k => localStorage.setItem('guitarlab.' + k, 'true'));
    // a window from "before" that never said goodbye (its beat is 10 minutes old), seeded once
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('guitarlab.diag.log', '[]');
      localStorage.setItem('guitarlab.diag.open', JSON.stringify({ old1: { t0: Date.now() - 3600000, beat: Date.now() - 600000, v: '2.8.1', app: 'main', page: 'chart', mem: '80 MB' } }));
    }
    window.__req = 0;
    const access = { inputs: new Map(), outputs: new Map(), sysexEnabled: true, onstatechange: null, addEventListener() {} };
    navigator.requestMIDIAccess = () => { window.__req++; return new Promise(r => setTimeout(() => r(access), 50)); };
  });
  const p = await ctx.newPage();
  await p.goto(env.URL);
  await p.waitForFunction(() => window.App && App.active && window.SLDiag);
  await wait(3300); // diag sweeps 3 s after start

  console.log('# a window that did not close the normal way');
  let log = await p.evaluate(() => SLDiag.log());
  const un = log.filter(e => e.kind === 'unclean');
  ok(un.length === 1 && un[0].page === 'chart' && un[0].v === '2.8.1' && /80 MB/.test(un[0].msg), 'logged once with its last page, version and memory: ' + JSON.stringify(un));
  const open = await p.evaluate(() => JSON.parse(localStorage.getItem('guitarlab.diag.open')));
  ok(!open.old1 && Object.keys(open).length === 1, 'the dead row is gone, this window has its own: ' + Object.keys(open));

  console.log('# errors, rejections, bus listeners, repeats');
  await p.evaluate(() => {
    setTimeout(() => { throw new Error('boom in a timer'); }, 0);
    Promise.reject(new TypeError('lost promise'));
    App.on('diag:test', () => { throw new Error('listener broke'); });
    App.emit('diag:test', {}); App.emit('diag:test', {}); App.emit('diag:test', {});
  });
  await wait(300);
  log = await p.evaluate(() => SLDiag.log());
  const by = k => log.filter(e => e.kind === k);
  ok(by('error').some(e => /boom in a timer/.test(e.msg) && /diag|test|:/.test(e.src || '') && e.page === 'quiz' && e.v), 'an uncaught error with its page and version: ' + JSON.stringify(by('error')));
  ok(by('rejection').some(e => /TypeError: lost promise/.test(e.msg)), 'an unhandled rejection: ' + JSON.stringify(by('rejection')));
  const bus = by('bus');
  ok(bus.length === 1 && /diag:test: listener broke/.test(bus[0].msg) && bus[0].n === 3, 'a throwing bus listener, three times = one entry n 3: ' + JSON.stringify(bus));
  ok(log.every(e => e.app === 'main' || e.kind === 'unclean'), 'app main');

  console.log('# the log stays small');
  const len = await p.evaluate(() => { for (let i = 0; i < 100; i++) SLDiag.note('error', 'spam ' + i); return SLDiag.log().length; });
  ok(len === 60, 'at most 60 entries: ' + len);

  console.log('# a normal reload is not a crash');
  await p.evaluate(() => SLDiag.clear());
  await p.reload();
  await p.waitForFunction(() => window.App && App.active && window.SLDiag);
  await wait(3300);
  log = await p.evaluate(() => SLDiag.log());
  ok(!log.some(e => e.kind === 'unclean'), 'no unclean entry after a reload: ' + JSON.stringify(log));

  console.log('# one Web MIDI access per page');
  const req = await p.evaluate(async () => {
    window.__req = 0;
    await Promise.all([App.midi.enable(), App.midi.enable(), App.midi.webAccess()]);
    const a = await App.midi.webAccess();
    return { n: window.__req, same: a === (await App.midi.webAccess()) };
  });
  ok(req.n === 1 && req.same, 'three callers at once, one requestMIDIAccess: ' + JSON.stringify(req));
  await b.close();

  console.log('# the Helix page uses the same access (3.0: a page of the one app, opened here through the old Gear link)');
  const b2 = await chromium.launch({ executablePath: env.CHROMIUM });
  const c2 = await b2.newContext();
  await c2.addInitScript(() => {
    ['help.seen', 'help.done', 'qz.landed', 'midi.wanted'].forEach(k => localStorage.setItem('guitarlab.' + k, 'true'));
    window.__req = 0;
    const access = { inputs: new Map(), outputs: new Map(), sysexEnabled: true, onstatechange: null, addEventListener() {} };
    navigator.requestMIDIAccess = () => { window.__req++; return Promise.resolve(access); };
  });
  const g = await c2.newPage();
  await g.goto(env.GEAR_URL);
  await g.waitForFunction(() => window.App && App.active);
  await g.evaluate(() => App.midi.enable());
  await g.evaluate(() => App.switchTo('helix'));
  await wait(3300);
  const gr = await g.evaluate(() => ({ n: window.__req, app: window.SLDiag && SLDiag.log().length >= 0 && (JSON.parse(localStorage.getItem('guitarlab.diag.open')) || {}) }));
  ok(gr.n === 1, 'the app + its Helix page: one requestMIDIAccess: ' + gr.n);
  const rows = Object.values(gr.app);
  ok(rows.length === 1 && rows[0].app === 'main' && rows[0].page === 'helix', 'one row in the open table, the one app on its Helix page (no second document): ' + JSON.stringify(gr.app));
  await b2.close();
  console.log(fails ? 'FAILED ' + fails : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
