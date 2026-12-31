// CONTROLLER REMOTE on Practice > Today (js/practicesession.js remote(), the page's
// onRemote in js/practiceplan.js): NEXT starts the next open block (time up: the
// check-in; the last open block running: "I'm done"), BACK opens the running
// block's tool again, STOP pauses it, 'nothing here' returns false. A learned CC
// works end to end (claimed: never reaches 'midi:raw'), the reserved double-tap
// key is claimed on the page, and typed teacher's notes are never lost to a pedal.
const { chromium } = require('playwright');
const env = require('./env');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }
const J = JSON.stringify;
const MAP = { next: { midi: { t: 'cc', n: 86, ch: null, port: '' }, key: null }, back: { midi: { t: 'cc', n: 87, ch: null, port: '' }, key: null }, stop: { midi: { t: 'cc', n: 85, ch: null, port: '' }, key: null } };

// the page's clock starts at NOON of today and runs on from there (kept over a
// reload), so a run near midnight never crosses into the next day
function noonClock() {
  const Real = Date; let off = +sessionStorage.getItem('__rp_off');
  if (!off) { const noon = new Real(); noon.setHours(12, 0, 0, 0); off = (noon.getTime() - Real.now()) || 1; sessionStorage.setItem('__rp_off', String(off)); }
  function Fixed(...a) { if (!new.target) return new Real(Real.now() + off).toString(); return Reflect.construct(Real, a.length ? a : [Real.now() + off], new.target); }
  Fixed.prototype = Real.prototype; Fixed.now = () => Real.now() + off; Fixed.UTC = Real.UTC; Fixed.parse = Real.parse;
  window.Date = Fixed;
}
async function newPage(browser, seed) {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript(noonClock);
  await ctx.addInitScript((seed) => {
    ['help.seen', 'help.done', 'qz.landed', 'midi.wanted'].forEach(k => localStorage.setItem('guitarlab.' + k, 'true'));
    localStorage.setItem('guitarlab.lights.on', 'false');
    for (const k in seed) localStorage.setItem('guitarlab.' + k, JSON.stringify(seed[k]));
    window.__wait = ms => new Promise(r => setTimeout(r, ms));
    window.__q = s => document.querySelector(s);
    window.__raw = []; window.__notes = []; window.__ev = [];
    // Web MIDI ports with onmidimessage (App.midi) and addEventListener
    function port(id, name) {
      const ls = new Set();
      return { id, name, type: 'input', state: 'connected', onmidimessage: null,
        addEventListener(t, f) { if (t === 'midimessage') ls.add(f); }, removeEventListener(t, f) { ls.delete(f); },
        emit(b) { const e = { data: new Uint8Array(b) }; if (this.onmidimessage) this.onmidimessage(e); ls.forEach(f => f(e)); } };
    }
    const lumi = port('li', 'LUMI Keys BLOCK'), modx = port('mi', 'MODX-1');
    const out = { id: 'mo', name: 'MODX-1', type: 'output', state: 'connected', send() {} };
    navigator.requestMIDIAccess = () => Promise.resolve({ inputs: new Map([['li', lumi], ['mi', modx]]), outputs: new Map([['mo', out]]), sysexEnabled: true, onstatechange: null });
    window.__send = (b, p) => (p === 'li' ? lumi : modx).emit(b);
    window.__cc = (n, v, p) => __send([0xB0, n, v], p);
    window.__press = (n, p) => { __cc(n, 127, p); __cc(n, 0, p); };
    window.__strike = (n, p) => { __send([0x90, n, 90], p); __send([0x80, n, 0], p); };
    window.__toast = () => { const t = document.getElementById('app-toast'); return t && !t.hidden ? t.textContent : ''; };
    window.__hud = () => { const h = document.getElementById('remote-hud'); return h && h.classList.contains('show') ? h.textContent : ''; };
    window.__clearToast = () => { const t = document.getElementById('app-toast'); if (t) t.hidden = true; };
    window.__ra = a => App.remoteAction(a, { via: 'test' });
    window.addEventListener('DOMContentLoaded', () => {
      App.on('midi:raw', d => __raw.push(d.bytes.join(' ')));
      App.on('midi:note', d => __notes.push((d.on ? 'on ' : 'off ') + d.midi));
      App.on('remote', d => __ev.push(d.action + ':' + d.via + ':' + (d.handled ? 1 : 0)));
    });
  }, seed || {});
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(env.URL);
  await page.waitForFunction(() => window.App && App.midi && App.midi.ready && App.active && App.remote && App.practicePlan && App.practiceSession);
  await page.evaluate(() => App.rig.settled());   // soundLAB's own question to the synth is answered: the answer is raw MIDI too
  return { ctx, page, errs };
}

(async () => {
  const browser = await chromium.launch({ executablePath: env.CHROMIUM, args: ['--autoplay-policy=no-user-gesture-required'] });

  console.log('# Today: the pedal on the session');
  let { ctx, page, errs } = await newPage(browser, { 'remote.map': MAP, 'remote.dbl': true, 'remote.dbl3': true });
  const pp = await page.evaluate(async () => {
    const o = {}, P = App.practiceSession, run = () => P.state().run || {};
    const today = async () => { App.switchTo('practiceplan'); await __wait(60); };
    P._weekday(1); P.setPicks(['keys']); P.setKind('both'); P.setLength(25);
    await today();
    o.blocks = P.state().parts.map(p => p.blocks.map(b => b.uid.split('.')[1]).join(' ')).join(' | ');
    o.remoteKey = App.remoteKeyPage();
    o.idle = JSON.stringify([__ra('stop'), __ra('back')]);
    o.n1 = __ra('next'); o.a1 = App.active; o.r1 = run().uid + ':' + run().running;
    await today();
    o.b1 = __ra('back'); o.ab = App.active;
    await today();
    o.s1 = __ra('stop'); o.rs = run().running; o.s2 = __ra('stop');
    o.b2 = __ra('back'); o.rb = run().running; // BACK takes a paused clock on
    await today();
    o.n2 = __ra('next'); o.a2 = App.active; o.r2 = run().uid; o.open1 = !(P.state().log.blocks['keys.five'] || {}).done;
    await today(); o.n3 = __ra('next'); o.a3 = App.active;
    await today(); o.n4 = __ra('next');
    await today(); o.n5 = __ra('next');
    await today(); o.n6 = __ra('next'); o.r6 = run().uid; // past the end: wraps to the first open block
    // the time is up: the check-in; put away unanswered, NEXT opens it again
    P._skip(60 * 60000); await __wait(60);
    o.dlg = !__q('#ps-check').hidden; __q('#ps-later').click(); await __wait(60);
    o.put = App.active + ':' + __q('#ps-check').hidden + ':' + !!run().ended;
    o.n7 = __ra('next'); o.dlg2 = !__q('#ps-check').hidden; o.b7 = __ra('back'); o.s7 = __ra('stop');
    __q('[data-ps-focus="3"]').click(); __q('[data-ps-fit="right"]').click(); __q('#ps-later').click(); await __wait(60);
    o.done1 = !!(P.state().log.blocks['keys.five'] || {}).done; o.after = App.active + ':' + !P.state().run;
    o.n8 = __ra('next'); o.r8 = run().uid; // the finished block is skipped
    // every block but the last one done: NEXT on the last open, running block is "I'm done"
    P.cancel();
    const all = App.store.get('ps.log', {}), L = all[P.state().day];
    ['keys.scale', 'keys.hands', 'keys.piece'].forEach(u => { L.blocks[u] = { done: true, secs: 60, focus: 3, fit: 'right' }; });
    App.store.set('ps.log', all); P.repaint();
    await today();
    o.n9 = __ra('next'); o.r9 = run().uid;
    await today();
    o.n10 = __ra('next'); o.dlg3 = !__q('#ps-check').hidden;
    __q('[data-ps-focus="3"]').click(); __q('[data-ps-fit="right"]').click(); __q('#ps-go').click(); await __wait(60);
    o.end = JSON.stringify([App.active, !P.state().run, __ra('next'), __ra('back'), __ra('stop')]);
    return o;
  });
  ok(pp.blocks === 'five scale | hands piece both' && pp.remoteKey === true, 'Keys, both lanes, 25 minutes; remoteKey on: ' + pp.blocks);
  ok(pp.idle === '[false,false]', 'STOP and BACK with nothing running are "nothing here": ' + pp.idle);
  ok(pp.n1 === 'Block: Five-finger exercise' && pp.a1 === 'piano' && pp.r1 === 'keys.five:true', 'NEXT starts the first open block and its clock: ' + pp.n1);
  ok(pp.b1 === 'Again: Five-finger exercise' && pp.ab === 'piano', 'BACK opens the running block’s tool again: ' + pp.b1);
  ok(pp.s1 === 'Paused: Five-finger exercise' && pp.rs === false && pp.s2 === false, 'STOP pauses the running block; a second STOP has nothing to stop');
  ok(pp.b2 === 'Again: Five-finger exercise' && pp.rb === true, 'BACK on a paused block takes the clock on');
  ok(pp.n2 === 'Block: Scale' && pp.a2 === 'piano' && pp.r2 === 'keys.scale' && pp.open1, 'NEXT again moves on to the next block; the one left stays open: ' + pp.n2);
  ok(pp.n3 === 'Block: Slow, one hand at a time' && pp.a3 === 'chart' && pp.n4 === 'Block: Loop the hard 4 bars' && pp.n5 === 'Block: Hands together', 'on through the Songs lane: ' + [pp.n3, pp.n4, pp.n5].join(' -> '));
  ok(pp.n6 === 'Block: Five-finger exercise' && pp.r6 === 'keys.five', 'NEXT past the end wraps to the first open block: ' + pp.n6);
  ok(pp.dlg && pp.put === 'practiceplan:true:true', 'time up shows the check-in; put away unanswered, the block still waits for it');
  ok(pp.n7 === 'Check in: Five-finger exercise' && pp.dlg2 && pp.b7 === false && pp.s7 === false, 'NEXT opens the check-in again; BACK and STOP have nothing to do then: ' + pp.n7);
  ok(pp.done1 && pp.after === 'practiceplan:true', 'answered: the block is done');
  ok(pp.n8 === 'Block: Scale' && pp.r8 === 'keys.scale', 'a finished block is skipped: ' + pp.n8);
  ok(pp.n9 === 'Block: Hands together' && pp.r9 === 'keys.both', 'NEXT finds the one block still open: ' + pp.n9);
  ok(pp.n10 === 'Check in: Hands together' && pp.dlg3, 'NEXT on the last open, running block = I’m done: ' + pp.n10);
  ok(pp.end === '["practiceplan",true,false,false,false]', 'session done: NEXT / BACK / STOP are "nothing here": ' + pp.end);

  console.log('# Today through MIDI');
  await ctx.close();
  ({ ctx, page, errs } = await newPage(browser, { 'remote.map': MAP, 'remote.dbl': true, 'remote.dbl3': true }));
  const pe = await page.evaluate(async () => {
    const o = {}, P = App.practiceSession;
    P._weekday(1); P.setPicks(['keys']); P.setKind('both'); P.setLength(25);
    App.switchTo('practiceplan'); await __wait(120);
    __clearToast();
    __press(87); await __wait(40); o.backToast = __toast(); o.backActive = App.active; // nothing runs yet
    await __wait(300); __clearToast(); __press(85); await __wait(40); o.stopToast = __toast();
    await __wait(300);
    __raw.length = 0; __press(86); await __wait(40);
    o.cc = App.active + '|' + __hud() + '|' + __raw.filter(b => /^176 86 /.test(b)).length;
    App.switchTo('practiceplan'); await __wait(60);
    await __wait(300); __press(85); await __wait(40); o.stopHud = __hud() + '|' + (P.state().run || {}).running;
    // the double-tap key: one strike nothing, two = NEXT
    await __wait(300);
    const lo = App.midi.range().lo; __notes.length = 0; __ev.length = 0;
    __strike(lo, 'li'); await __wait(400);
    o.one = App.active + '|' + __notes.length + '|' + __ev.length;
    __strike(lo, 'li'); await __wait(60); __strike(lo, 'li'); await __wait(40);
    o.two = App.active + '|' + __notes.length + '|' + __ev.join() + '|' + __hud();
    return o;
  });
  ok(/Nothing to go back to/.test(pe.backToast) && pe.backActive === 'practiceplan', 'nothing running: BACK by CC 87 has nothing to reopen (the core toast): ' + pe.backToast);
  ok(/Nothing to stop here/.test(pe.stopToast), 'CC 85 with nothing running: nothing to stop (the core toast): ' + pe.stopToast);
  ok(/^piano\|.*Block: Five-finger exercise\|0$/.test(pe.cc), 'CC 86 starts the first block, the HUD names it, the CC never reaches midi:raw: ' + pe.cc);
  ok(/Paused: Five-finger exercise\|false$/.test(pe.stopHud), 'CC 85 pauses the running block: ' + pe.stopHud);
  ok(pe.one === 'practiceplan|0|0', 'one strike of the lowest key on Today: claimed, silent, nothing happens: ' + pe.one);
  ok(/^piano\|0\|next:dbltap:1\|.*Block: Scale/.test(pe.two), 'double-tap the lowest key on Today = NEXT, silent: ' + pe.two);

  console.log('# after a reload, and typed notes');
  await page.reload();
  await page.waitForFunction(() => window.App && App.midi && App.midi.ready && App.active && App.remote && App.practicePlan && App.practiceSession);
  await page.evaluate(() => App.rig.settled());   // soundLAB's own question to the synth is answered: the answer is raw MIDI too
  const pr = await page.evaluate(async () => {
    const o = {}, P = App.practiceSession;
    App.switchTo('practiceplan'); await __wait(120);
    o.paused = (P.state().run || {}).uid + ':' + (P.state().run || {}).running;
    o.back = __ra('back'); o.ab = App.active; o.rb = (P.state().run || {}).running;
    App.switchTo('practiceplan'); await __wait(60);
    // notes typed a moment ago: the pedal moves on, and they are kept
    __q('#pp-notesd').open = true;
    const box = __q('#pp-notes'); box.focus(); box.value = 'Made-up note: slow and even'; box.dispatchEvent(new Event('input', { bubbles: true }));
    o.next = __ra('next'); o.an = App.active;
    o.kept = (App.store.get('pp.notes', null) || {}).text;
    return o;
  });
  ok(pr.paused === 'keys.scale:false', 'after a reload the running block is back, paused: ' + pr.paused);
  ok(pr.back === 'Again: Scale' && pr.ab === 'piano' && pr.rb === true, 'BACK opens its tool and takes the clock on: ' + pr.back);
  ok(pr.next === 'Block: Slow, one hand at a time' && pr.an === 'chart', 'NEXT moves on from it: ' + pr.next);
  ok(pr.kept === 'Made-up note: slow and even', 'notes typed just before the pedal are saved, not lost');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await browser.close();
  console.log(fails ? fails + ' FAILED' : 'all passed');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error('Error', e); process.exit(1); });
