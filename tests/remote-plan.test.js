// CONTROLLER REMOTE on the Practice plan (js/practiceplan.js): onRemote next /
// back / stop launches the next unfinished block and opens the last one again,
// 'nothing here' returns false, a learned CC works end to end (claimed: never
// reaches 'midi:raw'), and the reserved double-tap key is claimed on the plan
// page. (Until 2.5.3 this suite also covered the LUMI practice page, which
// left the app.)
const { chromium } = require('playwright');
const env = require('./env');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }
const J = JSON.stringify;
const MAP = { next: { midi: { t: 'cc', n: 86, ch: null, port: '' }, key: null }, back: { midi: { t: 'cc', n: 87, ch: null, port: '' }, key: null }, stop: { midi: { t: 'cc', n: 85, ch: null, port: '' }, key: null } };

async function newPage(browser, seed) {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, serviceWorkers: 'block' });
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
  await page.waitForFunction(() => window.App && App.midi && App.midi.ready && App.active && App.remote && App.practicePlan);
  return { ctx, page, errs };
}

(async () => {
  const browser = await chromium.launch({ executablePath: env.CHROMIUM, args: ['--autoplay-policy=no-user-gesture-required'] });

  console.log('# Practice plan');
  let { ctx, page, errs } = await newPage(browser, { 'remote.map': MAP, 'remote.dbl': true, 'remote.dbl3': true });
  const pp = await page.evaluate(async () => {
    const o = {}, P = App.practicePlan;
    App.practiceInstrument.set('piano');
    App.switchTo('practiceplan'); await __wait(120);
    o.items = P.state().availableItems.map(i => i.title).join(' | ');
    o.remoteKey = App.remoteKeyPage();
    o.idle = JSON.stringify([__ra('stop'), __ra('back')]);
    o.n1 = __ra('next'); o.a1 = App.active;
    App.switchTo('practiceplan'); await __wait(60);
    o.n2 = __ra('next'); o.a2 = App.active; o.kl = App.store.get('kl.sel', null);
    App.switchTo('practiceplan'); await __wait(60);
    o.b1 = __ra('back'); o.ab = App.active;
    App.switchTo('practiceplan'); await __wait(60);
    o.n3 = __ra('next'); o.a3 = App.active; o.running = (App.store.get('pp.running', null) || {}).item;
    // a Woodshed run is recorded: the piece block is measured complete
    const now = Date.now();
    App.practiceProgress.recordSession({ id: 'rp-shed-1', instrument: 'piano', mode: 'woodshed', startedAt: now, endedAt: now + 500, engagedSeconds: 0.5,
      status: 'complete', expected: 1, matched: 1, missed: 0, extra: 0, wrong: 0, tempo: null, timingSamples: 0, sumAbsTimingMs: 0, sumTimingMs: 0 });
    P.refresh();
    const st = P.state(); o.pieceDone = !!(st.session.items['pp-starter-piece'] || {}).done;
    App.switchTo('practiceplan'); await __wait(60);
    o.n4 = __ra('next'); o.a4 = App.active;
    App.switchTo('practiceplan'); await __wait(60);
    o.n5 = __ra('next'); o.a5 = App.active; // past the end: wraps to the first unfinished block
    App.switchTo('practiceplan'); await __wait(60);
    o.n6 = __ra('next');
    App.switchTo('practiceplan'); await __wait(60);
    o.n7 = __ra('next'); // the finished piece block is skipped
    App.switchTo('practiceplan'); await __wait(60);
    // the button path sets Back's block too
    __q('[data-pp-open="pp-starter-tune"]').click(); await __wait(30);
    App.switchTo('practiceplan'); await __wait(60);
    o.b2 = __ra('back');
    // a plan with no matching blocks: nothing to move on to or back to
    App.switchTo('practiceplan'); await __wait(60);
    P.preview('Sight-read the melody'); P.accept();
    o.empty = JSON.stringify([P.state().availableItems.length, __ra('next'), __ra('back'), __ra('stop')]);
    return o;
  });
  ok(pp.items === 'Tune up | C major · RH | Work on your piece | Ear & theory' && pp.remoteKey === true, 'starter plan for piano, remoteKey on: ' + pp.items);
  ok(pp.idle === '[false,false]', 'STOP and BACK (nothing launched yet) are "nothing here": ' + pp.idle);
  ok(pp.n1 === 'Block: Tune up' && pp.a1 === 'tuner', 'NEXT launches the first unfinished block: ' + pp.n1);
  ok(pp.n2 === 'Block: C major · RH' && pp.a2 === 'piano' && pp.kl === 'c-r', 'NEXT again moves past the casual Tuner block (which never completes) to the Keys lesson: ' + pp.n2);
  ok(pp.b1 === 'Again: C major · RH' && pp.ab === 'piano', 'BACK opens the last launched block again: ' + pp.b1);
  ok(pp.n3 === 'Block: Work on your piece' && pp.a3 === 'shed' && pp.running === 'pp-starter-piece', 'NEXT launches the piece with its measured tracking');
  ok(pp.pieceDone, 'a recorded Woodshed run completes the piece block');
  ok(pp.n4 === 'Block: Ear & theory' && pp.a4 === 'quiz', 'NEXT: the block after the last one: ' + pp.n4);
  ok(pp.n5 === 'Block: Tune up' && pp.a5 === 'tuner', 'NEXT past the end wraps to the first unfinished block: ' + pp.n5);
  ok(pp.n6 === 'Block: C major · RH' && pp.n7 === 'Block: Ear & theory', 'a block measured complete is skipped: ' + pp.n6 + ' -> ' + pp.n7);
  ok(pp.b2 === 'Again: Tune up', 'a block opened from its button is what BACK reopens: ' + pp.b2);
  ok(pp.empty === '[0,false,false,false]', 'no matching blocks: NEXT / BACK / STOP are "nothing here": ' + pp.empty);

  console.log('# Practice plan through MIDI');
  const pe = await page.evaluate(async () => {
    const o = {}, P = App.practicePlan;
    // a fresh student keeps the starter plan
    App.switchTo('practiceplan'); await __wait(60);
    __q('details.pp-notes').open = true;
    __q('#pp-name').value = 'Remote'; __q('#pp-add').click(); await __wait(30);
    o.items = P.state().availableItems.length;
    __clearToast();
    __press(87); await __wait(40); o.backToast = __toast(); o.backActive = App.active; // the new student has launched nothing
    await __wait(300);
    __raw.length = 0; __press(86); await __wait(40);
    o.cc = App.active + '|' + __hud() + '|' + __raw.filter(b => /^176 86 /.test(b)).length;
    App.switchTo('practiceplan'); await __wait(60);
    await __wait(300); __clearToast(); __press(85); await __wait(40); o.stopToast = __toast();
    // the double-tap key: one strike nothing, two = NEXT
    await __wait(300);
    const lo = App.midi.range().lo; __notes.length = 0; __ev.length = 0;
    __strike(lo, 'li'); await __wait(400);
    o.one = App.active + '|' + __notes.length + '|' + __ev.length;
    __strike(lo, 'li'); await __wait(60); __strike(lo, 'li'); await __wait(40);
    o.two = App.active + '|' + __notes.length + '|' + __ev.join() + '|' + __hud();
    return o;
  });
  ok(pe.items === 4 && /Nothing to go back to/.test(pe.backToast) && pe.backActive === 'practiceplan', 'a new student: BACK by CC 87 has nothing to reopen (the core toast): ' + pe.backToast);
  ok(/^tuner\|.*Block: Tune up\|0$/.test(pe.cc), 'CC 86 launches the first block, the HUD names it, the CC never reaches midi:raw: ' + pe.cc);
  ok(/Nothing to stop here/.test(pe.stopToast), 'CC 85 on the plan: nothing to stop (the core toast): ' + pe.stopToast);
  ok(pe.one === 'practiceplan|0|0', 'one strike of the lowest key on the plan: claimed, silent, nothing happens: ' + pe.one);
  ok(/^piano\|0\|next:dbltap:1\|.*Block: C major/.test(pe.two), 'double-tap the lowest key on the plan = NEXT, silent: ' + pe.two);

  console.log('# Practice plan after a reload, and a typed draft');
  await page.reload();
  await page.waitForFunction(() => window.App && App.midi && App.midi.ready && App.active && App.remote && App.practicePlan);
  const pr = await page.evaluate(async () => {
    const o = {}, P = App.practicePlan;
    App.switchTo('practiceplan'); await __wait(120);
    o.student = P.state().student.name; o.last = P.state().session.last;
    o.back = __ra('back'); o.ab = App.active;
    App.switchTo('practiceplan'); await __wait(60);
    o.next = __ra('next'); o.an = App.active;
    App.switchTo('practiceplan'); await __wait(60);
    // lesson notes typed but not reviewed: the pedal must not wipe them
    __q('details.pp-notes').open = true;
    const notes = __q('#pp-notes'); notes.focus(); notes.value = 'Scales: D major RH\nTune up';
    __clearToast();
    o.dNext = __ra('next'); o.dActive = App.active; o.dToast = __toast();
    __clearToast(); o.dBack = __ra('back'); o.dBackToast = __toast();
    await __wait(300); __clearToast(); __press(86); await __wait(40);
    o.dCC = App.active + '|' + __toast() + '|' + __hud();
    o.kept = __q('#pp-notes').value;
    // reviewed, not accepted: still held back, said so
    __q('#pp-review').click(); await __wait(30);
    __clearToast(); o.rNext = __ra('next'); o.rToast = __toast();
    // a typed Doc link, too
    __q('#pp-notes').value = P.state().plan.source || '';
    __q('#pp-link').value = 'https://docs.google.com/document/d/abc123/edit';
    __clearToast(); o.lNext = __ra('next'); o.lToast = __toast();
    __q('#pp-link').value = P.state().student.docUrl || '';
    notes.blur();
    o.clean = __ra('next'); o.ac = App.active;
    return o;
  });
  ok(pr.student === 'Remote' && pr.last === 'pp-starter-keys', 'the block last opened is in the day\'s session record: ' + pr.last);
  ok(pr.back === 'Again: C major · RH' && pr.ab === 'piano', 'after a reload BACK still reopens the last block: ' + pr.back);
  ok(pr.next === 'Block: Work on your piece' && pr.an === 'shed', 'after a reload NEXT moves on from it (not back to Tune up): ' + pr.next);
  ok(pr.dNext === false && pr.dActive === 'practiceplan' && pr.dToast === 'Review or clear your lesson notes first' && pr.dBack === false && /lesson notes/.test(pr.dBackToast), 'typed lesson notes: NEXT and BACK stay on the plan and say why: ' + pr.dToast);
  ok(/^practiceplan\|Review or clear your lesson notes first\|$/.test(pr.dCC), 'CC 86 with a draft: the page\'s reason, not the core toast, no HUD: ' + pr.dCC);
  ok(pr.kept === 'Scales: D major RH\nTune up', 'the draft is kept');
  ok(pr.rNext === false && pr.rToast === 'Accept or clear your lesson notes first', 'a reviewed, unaccepted draft: ' + pr.rToast);
  ok(pr.lNext === false && /Doc link/.test(pr.lToast), 'a typed Doc link holds it back too: ' + pr.lToast);
  ok(pr.clean === 'Block: Ear & theory' && pr.ac === 'quiz', 'cleared: NEXT launches again: ' + pr.clean);
  ok(!errs.length, 'no page errors: ' + J(errs)); await ctx.close();

  await browser.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
