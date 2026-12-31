// THE MASTER TRANSPORT (3.0, js/transport.js): ONE Play / Stop / Record control in the top bar,
// joined to the key chip, for whatever the app plays. What this suite holds it to:
//   - on a page with nothing to play it is the metronome;
//   - it presses the page's real player (the Neck / Tab / Notation scale run, the Piano scale run
//     and a Keys lesson run, the Jam band, the chord progression) and the page's own button and
//     this one always show the same thing;
//   - Stop stops everything, wherever it plays;
//   - Record shows only where the page can record;
//   - 'transport:master' says once what changed, whoever caused it;
//   - its words (aria-label + title) name the thing;
//   - a phone keeps one row at 390 px: Play alone (Stop while anything plays), no Stop button.
const { chromium } = require('playwright');
const env = require('./env');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }
const J = (x) => JSON.stringify(x);

async function open(browser, opts, seed, fresh) {
  const ctx = await browser.newContext(opts);
  await ctx.addInitScript(([seed, fresh]) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    if (!fresh) { localStorage.setItem('guitarlab.help.seen', 'true'); localStorage.setItem('guitarlab.help.done', 'true'); }
    localStorage.setItem('guitarlab.qz.landed', 'true');
    for (const k in seed) localStorage.setItem('guitarlab.' + k, JSON.stringify(seed[k]));
  }, [seed || {}, !!fresh]);
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && /transport/i.test(m.text())) errs.push('console: ' + m.text()); });
  await page.goto(env.URL);
  await page.waitForFunction(() => window.App && App.active && App.transport);
  await page.evaluate(() => {
    window.__tm = []; window.__claims = [];
    App.on('transport:master', (d) => window.__tm.push(JSON.parse(JSON.stringify(d))));
    App.on('transport:claim', (d) => window.__claims.push(d && d.owner));
  });
  await page.waitForTimeout(250);
  return { ctx, page, errs };
}
const go = async (page, name) => { await page.evaluate(n => App.switchTo(n), name); await page.waitForFunction(n => App.active === n, name); await page.waitForTimeout(120); };
// wait until fn() is true in the page (the app answers within a frame; the suites share 4 cores)
const until = (page, fn, arg) => page.waitForFunction(fn, arg, { timeout: 10000 }).then(() => true, () => false);
const ui = (page) => page.evaluate(() => {
  const p = document.getElementById('tp-play'), s = document.getElementById('tp-stop'), r = document.getElementById('tp-rec'), tp = document.getElementById('tp');
  const shown = (e) => !!(e && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden');
  return { st: App.transport.state(), mode: p.getAttribute('data-tp'), play: p.getAttribute('aria-label'), playTitle: p.title, on: p.classList.contains('on'),
    stop: s.getAttribute('aria-label'), stopTitle: s.title, stopShown: shown(s), rec: r.getAttribute('aria-label'), recShown: shown(r), recPressed: r.getAttribute('aria-pressed'),
    live: tp.classList.contains('live'), owner: tp.getAttribute('data-owner'), target: tp.getAttribute('data-target'), met: App.metronome.running() };
});
const events = (page) => page.evaluate(() => window.__tm.splice(0));
const acts = (list) => list.map(e => e.action + ':' + e.owner).join(' ');
const text = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); return e ? e.textContent.trim() : null; }, sel);

(async () => {
  const b = await chromium.launch({ executablePath: env.CHROMIUM, args: ['--autoplay-policy=no-user-gesture-required'] });
  let { ctx, page, errs } = await open(b, { viewport: { width: 1280, height: 800 } },
    { 'ch.track': [{ rootPc: 9, quality: 'min', roman: 'i' }, { rootPc: 5, quality: 'maj', roman: 'VI' }] });

  console.log('# the control: one piece with the key chip');
  const dom = await page.evaluate(() => {
    const tp = document.getElementById('tp'), chip = document.getElementById('ctx-btn');
    const a = tp.getBoundingClientRect(), c = chip.getBoundingClientRect();
    return { parent: tp.parentNode.id, next: tp.nextElementSibling && tp.nextElementSibling.id, role: tp.getAttribute('role'), name: tp.getAttribute('aria-label'),
      kids: Array.from(tp.children).map(x => x.tagName + '#' + x.id), recHidden: document.getElementById('tp-rec').hidden,
      gap: Math.round(c.left - a.right), sameRow: Math.abs(a.top - c.top) < 1 && Math.abs(a.height - c.height) < 1,
      api: ['state', 'play', 'pause', 'toggle', 'stop', 'record', 'of'].filter(k => typeof App.transport[k] === 'function').length, same: window.SLTransport === App.transport,
      of: [!!App.transport.of('jam'), !!App.transport.of('met'), App.transport.of('theory'), App.transport.of('nope')] };
  });
  ok(dom.parent === 'tabs' && dom.next === 'ctx-btn', '#tp sits in the top bar tools right before the key chip (other chips come before it): ' + dom.parent + ' / ' + dom.next);
  ok(dom.role === 'group' && dom.name === 'Play, stop and record', 'it is a named group: ' + dom.name);
  ok(dom.kids.join(' ') === 'BUTTON#tp-play BUTTON#tp-stop BUTTON#tp-rec' && dom.recHidden, 'Play, Stop and (hidden) Record, in that order: ' + dom.kids.join(' '));
  ok(dom.gap === 0 && dom.sameRow, 'the two halves touch and are one height: gap ' + dom.gap);
  ok(dom.api === 7 && dom.same, 'App.transport = SLTransport with state / play / pause / toggle / stop / record / of');
  ok(dom.of[0] && dom.of[1] && dom.of[2] === null && dom.of[3] === null, 'of(page) hands out a page transport, of("met") the metronome, null where there is none');

  console.log('# a page with nothing to play: the metronome');
  await go(page, 'theory'); await events(page);
  let u = await ui(page);
  ok(u.st.target === 'met' && u.st.label === 'Metronome' && !u.st.playing && !u.st.canPause && !u.st.canRecord, 'the Circle page has no player: the target is the metronome: ' + J(u.st));
  ok(u.mode === 'play' && u.play === 'Play: Metronome' && u.playTitle === u.play && !u.on && !u.live, 'the button says so: ' + u.play);
  ok(u.stop === 'Stop everything' && u.stopTitle === u.stop && u.stopShown && !u.recShown, 'Stop is "Stop everything"; Record is not shown: ' + u.stop);
  await page.click('#tp-play');
  ok(await until(page, () => App.metronome.running()), 'Play starts the metronome');
  u = await ui(page);
  ok(u.st.playing && u.st.owner === 'met' && u.mode === 'stop' && u.play === 'Stop: Metronome' && u.on && u.live && u.owner === 'met', 'the button turns into its Stop: ' + J([u.play, u.st.owner, u.on]));
  ok(await page.evaluate(() => document.getElementById('met-btn').classList.contains('on')), 'the metronome button in the corner shows it too');
  let ev = await events(page);
  ok(ev.length === 1 && ev[0].action === 'play' && ev[0].owner === 'met' && ev[0].playing && !ev[0].paused && !ev[0].recording, "one 'transport:master' play: " + J(ev));
  await page.click('#tp-play');
  ok(await until(page, () => !App.metronome.running()), 'the same button stops it (the metronome cannot pause)');
  ev = await events(page);
  ok(ev.length === 1 && ev[0].action === 'stop' && ev[0].owner === 'met' && !ev[0].playing, "one 'transport:master' stop, with who stopped: " + J(ev));
  await page.evaluate(() => App.emit('met:toggle', {}));   // what the key menu's own button sends
  ok(await until(page, () => document.getElementById('tp-play').getAttribute('data-tp') === 'stop'), 'started from the key menu, the master shows it');
  await page.evaluate(() => { window.__claims.length = 0; });
  await page.click('#tp-stop');
  ok(await until(page, () => !App.metronome.running()), 'Stop everything stops the click');
  ev = await events(page);
  const claims = await page.evaluate(() => window.__claims.slice());
  ok(acts(ev) === 'play:met stop:met', 'the bus heard both, whoever pressed: ' + acts(ev));
  ok(claims[claims.length - 1] === 'master', "Stop sends 'transport:claim' { owner: 'master' }: " + J(claims));

  console.log('# the Neck: the scale run');
  await go(page, 'fretboard'); await events(page);
  u = await ui(page);
  ok(u.st.target === 'fretboard' && u.st.label === 'Scale run' && u.st.canPause && u.play === 'Play: Scale run', 'on the Neck Play is the scale run: ' + J(u.st));
  await page.click('#tp-play');
  ok(await until(page, () => App.transport.state().playing && App.transport.state().owner === 'fretboard'), 'Play starts the runner');
  ok(await until(page, () => /Pause/.test(document.getElementById('fb-pr-play').textContent)), "the page's own button shows Pause");
  u = await ui(page);
  ok(u.mode === 'pause' && u.play === 'Pause: Scale run' && u.on && u.met, 'the master is its Pause, and the run brought the click: ' + J([u.play, u.met]));
  ev = await events(page);
  ok(acts(ev) === 'play:fretboard', 'one play for the run and its click: ' + acts(ev));
  await page.click('#tp-play');
  ok(await until(page, () => App.transport.state().paused), 'Pause pauses it');
  u = await ui(page);
  ok(!u.st.playing && u.st.paused && u.st.owner === 'fretboard' && u.mode === 'play' && u.play === 'Play: Scale run' && u.live && !u.met, 'paused: Play again, Stop still has something to stop, the click stopped with the run: ' + J(u.st));
  ok(/Play/.test(await text(page, '#fb-pr-play')), "the page's button is Play again");
  await page.click('#tp-play');
  ok(await until(page, () => App.transport.state().playing), 'Play goes on from there');
  ev = await events(page);
  ok(acts(ev) === 'pause:fretboard play:fretboard', 'pause, then play: ' + acts(ev));
  await page.click('#fb-pr-play');
  ok(await until(page, () => document.getElementById('tp-play').getAttribute('data-tp') === 'play' && App.transport.state().paused), "the page's own Pause shows on the master");
  await page.click('#fb-pr-play');
  ok(await until(page, () => document.getElementById('tp-play').getAttribute('data-tp') === 'pause'), "the page's own Play too");
  await events(page);
  await go(page, 'tab');
  u = await ui(page);
  ok(u.st.playing && u.st.owner === 'tab' && u.st.target === 'tab' && u.mode === 'pause', 'the Tab page shares the runner: it keeps playing, the master follows: ' + J(u.st));
  await page.click('#tp-play');
  ok(await until(page, () => App.transport.state().paused && /Play/.test(document.querySelector('#panel-tab .fb-alt-play').textContent)), "paused from the Tab page, its own button says Play");
  await go(page, 'notation');
  await page.click('#tp-play');
  ok(await until(page, () => App.transport.state().playing && App.transport.state().owner === 'notation' && /Pause/.test(document.querySelector('#panel-notation .fb-alt-play').textContent)), 'and started again from Notation');
  await events(page);
  await page.click('#tp-stop');
  ok(await until(page, () => { const s = App.transport.state(); return !s.playing && !s.paused && !App.metronome.running(); }), 'Stop ends the run and its click, back at the first note');
  ev = await events(page); u = await ui(page);
  ok(acts(ev) === 'stop:notation', 'one stop for both: ' + acts(ev));
  ok(u.mode === 'play' && !u.on && !u.live, 'the control is at rest again');
  await go(page, 'fretboard');
  await page.click('#tp-play'); await until(page, () => App.transport.state().playing);
  await page.click('#tp-play'); await until(page, () => App.transport.state().paused);
  await events(page);
  await page.click('#tp-stop');
  ok(await until(page, () => !App.transport.state().paused), 'Stop on a paused run takes it back to the start');
  ev = await events(page);
  ok(acts(ev) === 'stop:fretboard', 'that is a stop too: ' + acts(ev));

  console.log('# leaving the page');
  await page.click('#tp-play'); await until(page, () => App.transport.state().playing);
  await events(page);
  await go(page, 'theory');
  ok(await until(page, () => { const s = App.transport.state(); return !s.playing && s.paused; }), 'the run pauses when its pages are left, and the master knows');
  u = await ui(page);
  ok(u.st.target === 'met' && u.st.owner === 'fretboard' && u.play === 'Play: Metronome' && u.live, 'here Play is the metronome again; Stop still holds the paused run: ' + J(u.st));
  ev = await events(page);
  ok(acts(ev) === 'pause:fretboard', 'the bus heard the pause: ' + acts(ev));
  await page.click('#tp-stop');
  ok(await until(page, () => !App.transport.state().paused && !document.getElementById('tp').classList.contains('live')), 'Stop from another page clears it');

  console.log('# Piano: the scale run and a lesson run');
  await go(page, 'piano'); await events(page);
  u = await ui(page);
  ok(u.st.target === 'piano' && u.st.label === 'Scale run' && u.st.canPause, 'on Piano Play is the scale run: ' + J(u.st));
  await page.click('#tp-play');
  ok(await until(page, () => App.transport.state().playing && /Pause/.test(document.getElementById('pn-play').textContent)), "Play starts it; the page's own button shows Pause");
  await page.click('#tp-play');
  ok(await until(page, () => App.transport.state().paused && /Play/.test(document.getElementById('pn-play').textContent)), 'Pause pauses it on both');
  await page.click('#pn-play');
  ok(await until(page, () => document.getElementById('tp-play').getAttribute('data-tp') === 'pause'), "the page's own Play shows on the master");
  await page.click('#tp-stop');
  ok(await until(page, () => { const s = App.transport.state(); return !s.playing && !s.paused && !App.metronome.running(); }), 'Stop ends it');
  ev = await events(page);
  ok(acts(ev) === 'play:piano pause:piano play:piano stop:piano', 'the bus heard every step: ' + acts(ev));
  await page.evaluate(() => App.keysLessons.start());
  ok(await until(page, () => !!App.keysLessons.run && App.transport.state().playing), 'a lesson run is the page’s transport while it goes');
  u = await ui(page);
  ok(u.st.label === 'Scale lesson' && !u.st.canPause && u.mode === 'stop' && u.play === 'Stop: Scale lesson' && u.st.owner === 'piano', 'it cannot pause: the button is its Stop: ' + J([u.play, u.st]));
  await page.click('#tp-play');
  ok(await until(page, () => !App.keysLessons.run && !App.transport.state().playing), 'that Stop ends the run, like the card’s own button');
  ok((await page.evaluate(() => App.keysLessons.view)) === 'list', 'the lesson list is back');
  ev = await events(page);
  ok(acts(ev) === 'play:piano stop:piano', 'play and stop on the bus: ' + acts(ev));
  await page.evaluate(() => App.keysLessons.start());
  await until(page, () => !!App.keysLessons.run && document.getElementById('kl-stop'));
  await page.click('#kl-stop');
  ok(await until(page, () => document.getElementById('tp-play').getAttribute('data-tp') === 'play' && !App.transport.state().playing), "the card's own Stop shows on the master");
  await page.evaluate(() => { App.store.set('kl.reps', 0); App.keysLessons.start(); });
  await until(page, () => !!App.keysLessons.run);
  const inf = await page.evaluate(() => !!App.keysLessons.run.inf);
  await page.click('#tp-stop');
  ok(inf && await until(page, () => !App.keysLessons.run && App.keysLessons.view !== 'run'), 'Stop everything ends an endless run the way End run does: view ' + await page.evaluate(() => App.keysLessons.view));
  await page.evaluate(() => { App.store.set('kl.reps', 2); });

  console.log('# the Jam band, and Stop from another page');
  await go(page, 'jam'); await events(page);
  u = await ui(page);
  ok(u.st.target === 'jam' && u.st.label === 'Jam band' && !u.st.canPause && u.play === 'Play: Jam band', 'on Jam Play is the band: ' + J(u.st));
  await page.click('#tp-play');
  ok(await until(page, () => App.transport.state().playing && App.transport.state().owner === 'jam' && /Stop/.test(document.getElementById('jam-play').textContent)), "Play starts the band; the page's own button shows Stop");
  u = await ui(page);
  ok(u.mode === 'stop' && u.play === 'Stop: Jam band' && u.on, 'the band cannot pause: the button is its Stop: ' + u.play);
  await go(page, 'theory');
  u = await ui(page);
  ok(u.st.playing && u.st.owner === 'jam' && u.st.target === 'jam' && u.play === 'Stop: Jam band' && u.owner === 'jam', 'on another page the master still shows the band playing: ' + J(u.st));
  ev = await events(page);
  ok(acts(ev) === 'play:jam', 'one play, none for the page switch: ' + acts(ev));
  await page.click('#tp-stop');
  ok(await until(page, () => !App.transport.state().playing && !App.moduleOf('jam').transport.state().playing), 'Stop ends the band from there');
  ev = await events(page); u = await ui(page);
  ok(acts(ev) === 'stop:jam' && u.play === 'Play: Metronome', 'one stop; Play is the metronome again here: ' + acts(ev) + ' / ' + u.play);
  await go(page, 'jam');
  await page.click('#jam-play');
  ok(await until(page, () => document.getElementById('tp-play').getAttribute('data-tp') === 'stop'), "the band's own Play shows on the master");
  await go(page, 'fretboard');
  await page.click('#fb-pr-play');
  ok(await until(page, () => { const s = App.transport.state(); return s.playing && s.owner === 'fretboard' && App.moduleOf('jam').transport.state().playing; }), 'the band and a scale run at once: the page on screen is the owner');
  await events(page);
  await page.click('#tp-stop');
  ok(await until(page, () => !App.transport.state().playing && !App.transport.state().paused && !App.moduleOf('jam').transport.state().playing), 'Stop everything ends both');
  ev = await events(page);
  ok(ev.length === 1 && ev[0].action === 'stop', 'a Stop that ends two things is one event: ' + acts(ev));
  await go(page, 'piano');
  await page.evaluate(() => App.emit('met:toggle', {}));
  await until(page, () => App.metronome.running());
  u = await ui(page);
  ok(u.st.playing && u.st.owner === 'met' && u.st.target === 'piano' && u.mode === 'play' && u.play === 'Play: Scale run' && u.live, 'the click alone never takes a page’s Play button: ' + J(u.st));
  await page.click('#tp-stop');
  ok(await until(page, () => !App.metronome.running() && !App.transport.state().playing), 'Stop stops the click there');
  await events(page);

  console.log('# Chords: the progression');
  await go(page, 'chords');
  u = await ui(page);
  ok(u.st.target === 'chords' && u.st.label === 'Chord progression' && !u.st.canPause && u.play === 'Play: Chord progression', 'with chords in the progression Play is the progression: ' + J(u.st));
  await page.click('#tp-play');
  ok(await until(page, () => App.transport.state().playing && document.getElementById('ch-play').textContent === 'Stop'), "Play starts it; the page's own button shows Stop");
  u = await ui(page);
  ok(u.mode === 'stop' && u.play === 'Stop: Chord progression', 'the button is its Stop: ' + u.play);
  await page.click('#tp-play');
  ok(await until(page, () => !App.transport.state().playing && document.getElementById('ch-play').textContent === 'Play'), 'and stops it on both');
  await page.click('#ch-play');
  ok(await until(page, () => document.getElementById('tp-play').getAttribute('data-tp') === 'stop'), "the page's own Play shows on the master");
  await go(page, 'theory');
  ok(await until(page, () => !App.transport.state().playing), 'the progression stops when its page is left, and the master follows');
  ev = await events(page);
  ok(acts(ev) === 'play:chords stop:chords play:chords stop:chords', 'the bus heard it all: ' + acts(ev));

  console.log('# Record: only where the page can record');
  const recs = [];
  for (const n of ['quiz', 'theory', 'fretboard', 'tab', 'notation', 'chords', 'piano', 'jam']) {
    await go(page, n);
    const r = await ui(page);
    recs.push(n + ':' + (r.recShown ? 'shown' : 'hidden') + (r.st.canRecord ? '!' : ''));
  }
  ok(recs.every(x => /:hidden$/.test(x)), 'no Record button on pages that cannot record: ' + recs.join(' '));
  await page.evaluate(() => {
    const st = window.__rec = { playing: false, recording: false };
    const say = () => App.emit('transport:changed', { page: 'tprec' });
    App.addPage('tprec', 'Rec', null, { init: (el) => { el.innerHTML = '<div class="card">A page that records</div>'; },
      transport: { label: () => 'Voice take', state: () => ({ playing: st.playing, paused: false, recording: st.recording }),
        play: () => { st.playing = true; say(); }, stop: () => { st.playing = false; st.recording = false; say(); },
        record: () => { st.recording = !st.recording; say(); } } });
  });
  await go(page, 'tprec'); await events(page);
  u = await ui(page);
  ok(u.st.canRecord && u.recShown && u.rec === 'Record: Voice take' && u.recPressed === 'false', 'a page that can record gets the Record button, named: ' + J([u.rec, u.recPressed]));
  ok(await page.evaluate(() => document.getElementById('tabs').classList.contains('tp-rec')), 'the tools know Record is in (its place is kept free otherwise)');
  await page.click('#tp-rec');
  ok(await until(page, () => App.transport.state().recording), 'Record starts recording');
  u = await ui(page);
  ok(u.recPressed === 'true' && u.rec === 'Stop recording: Voice take' && u.st.owner === 'tprec' && u.live, 'the button is pressed and says how to stop: ' + J([u.rec, u.recPressed]));
  await page.click('#tp-rec');
  ok(await until(page, () => !App.transport.state().recording), 'the same button stops recording');
  ev = await events(page);
  ok(acts(ev) === 'record:tprec stop:tprec', "the bus: record, then stop: " + acts(ev));
  await page.click('#tp-rec'); await page.click('#tp-play');
  await until(page, () => App.transport.state().playing && App.transport.state().recording);
  await go(page, 'theory');
  u = await ui(page);
  ok(u.recShown && u.recPressed === 'true' && u.st.target === 'tprec' && u.play === 'Stop: Voice take', 'while it records, another page still shows and reaches it: ' + J(u.st));
  await page.click('#tp-stop');
  ok(await until(page, () => { const s = App.transport.state(); return !s.playing && !s.recording; }), 'Stop everything ends the take');
  u = await ui(page); ev = await events(page);
  ok(!u.recShown && u.play === 'Play: Metronome', 'and Record leaves with it on a page that cannot record');
  ok(acts(ev) === 'record:tprec play:tprec stop:tprec', 'record, play and ONE stop: ' + acts(ev));
  ok(errs.length === 0, 'no page errors: ' + errs.join(' | '));
  await ctx.close();

  console.log('# a phone: one row, Play alone');
  ({ ctx, page, errs } = await open(b, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }));
  const row = (page) => page.evaluate(() => {
    const mid = (e) => { const r = e.getBoundingClientRect(); return r.top + r.height / 2; };
    const brand = mid(document.querySelector('.brand'));
    const on = (id) => { const e = document.getElementById(id); return e.getClientRects().length ? Math.abs(mid(e) - brand) < 14 : null; };
    const key = document.getElementById('ctx-key').getBoundingClientRect(), set = document.getElementById('settings-btn').getBoundingClientRect();
    return { play: on('tp-play'), stop: on('tp-stop'), rec: on('tp-rec'), chip: on('ctx-btn'), met: on('met-btn'), set: on('settings-btn'),
      next: document.getElementById('tp').nextElementSibling.id, over: document.documentElement.scrollWidth > innerWidth, key: Math.round(key.width),
      right: Math.round(innerWidth - set.right), setW: Math.round(set.width), text: document.getElementById('ctx-key').textContent };
  });
  await go(page, 'fretboard');
  let r = await row(page);
  ok(r.play && r.chip && r.met && r.set && !r.over && r.right >= 0 && r.right < 20, 'at 390 px Play, the key, the metronome and Settings share the logo’s row: ' + J(r));
  ok(r.stop === null && r.rec === null && r.next === 'ctx-btn', 'no Stop button and no Record there');
  ok(r.key > 30 && r.setW >= 34, 'the key name still shows (' + r.key + ' px of "' + r.text + '") and the corner buttons keep their size (' + r.setW + ' px)');
  u = await ui(page);
  ok(u.mode === 'play' && u.play === 'Play: Scale run', 'Play is the page’s player: ' + u.play);
  await page.tap('#tp-play');
  ok(await until(page, () => App.transport.state().playing), 'a tap starts it');
  u = await ui(page);
  ok(u.mode === 'all' && u.play === 'Stop everything' && u.on, 'while anything plays the one button is Stop everything: ' + u.play);
  await page.tap('#tp-play');
  ok(await until(page, () => { const s = App.transport.state(); return !s.playing && !s.paused && !App.metronome.running(); }), 'a tap stops everything');
  await go(page, 'chords');
  u = await ui(page);
  ok(u.st.target === 'met' && u.play === 'Play: Metronome', 'Chords with no progression has nothing to play: the metronome: ' + J(u.st));
  await go(page, 'jam');
  await page.tap('#tp-play');
  ok(await until(page, () => App.transport.state().owner === 'jam'), 'the band from the phone');
  await go(page, 'theory');
  u = await ui(page);
  ok(u.play === 'Stop everything' && u.on, 'on another page the button still stops it: ' + u.play);
  await page.tap('#tp-play');
  ok(await until(page, () => !App.transport.state().playing), 'and it does');
  await page.evaluate(() => {
    const st = { recording: false }, say = () => App.emit('transport:changed', { page: 'tprec' });
    App.addPage('tprec', 'Rec', null, { init: (el) => { el.innerHTML = '<div class="card">A page that records</div>'; },
      transport: { label: 'Voice take', state: () => ({ playing: false, paused: false, recording: st.recording }), play: () => {}, stop: () => { st.recording = false; say(); }, record: () => { st.recording = !st.recording; say(); } } });
  });
  await go(page, 'tprec');
  r = await row(page);
  ok(r.play && r.rec && r.chip && r.set && !r.over && r.stop === null, 'with Record in, still one row and no sideways scroll: ' + J(r));
  await page.tap('#tp-rec');
  ok(await until(page, () => App.transport.state().recording && document.getElementById('tp-play').getAttribute('data-tp') === 'all'), 'a take from the phone; the first button is Stop everything');
  await page.tap('#tp-play');
  ok(await until(page, () => !App.transport.state().recording), 'which ends the take');
  ok(errs.length === 0, 'no page errors: ' + errs.join(' | '));
  await ctx.close();

  ({ ctx, page, errs } = await open(b, { viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true }, { 'fb.root': 8, 'fb.scale': 'harmonicMinor' }));
  await go(page, 'piano');
  r = await row(page);
  ok(r.play && r.chip && r.met && r.set && !r.over && r.right >= 0 && r.key > 30, 'at 360 px with a long key name: one row, no sideways scroll, the key still reads: ' + J(r));
  ok(errs.length === 0, 'no page errors: ' + errs.join(' | '));
  await ctx.close();

  console.log('# the welcome tour names it');
  ({ ctx, page, errs } = await open(b, { viewport: { width: 1280, height: 800 } }, {}, true));
  const card = await until(page, () => !!document.querySelector('.hp-card .hp-t'));
  let found = null;
  for (let i = 0; card && i < 8 && !found; i++) {
    found = await page.evaluate(() => {
      if (document.querySelector('.hp-card .hp-t').textContent !== 'One Play button') return null;
      const ring = document.querySelector('.hp-ring').getBoundingClientRect(), tp = document.getElementById('tp').getBoundingClientRect();
      return { x: document.querySelector('.hp-card .hp-x').textContent, around: ring.width > 0 && Math.abs(ring.left - (tp.left - 6)) < 2 && Math.abs(ring.width - (tp.width + 12)) < 2 };
    });
    if (!found) await page.click('#hp-next');
  }
  ok(found && found.around && /Stop stops everything/.test(found.x), 'the first-run tour has a "One Play button" step, pointing at the control: ' + J(found));
  ok(errs.length === 0, 'no page errors: ' + errs.join(' | '));
  await ctx.close();

  await b.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
