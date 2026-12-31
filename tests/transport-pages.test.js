// THE PAGES' HAND-OVER TO THE MASTER TRANSPORT (3.0): the one Play / Pause / Stop / Record control
// in the top bar (js/transport.js) drives a page through the `transport` object the page gives
// App.register, read with App.moduleOf(page).transport:
//   { label, state() -> { playing, paused, recording }, play(), pause()?, stop(), record()?,
//     canRecord()?, canPause()?, canPlay()? }
// and a page says "my state changed" with App.emit('transport:changed', { page }).
//
// This suite does not need the top bar's control: it reads each page's object and checks, page
// by page, that it is the SAME thing as the page's own buttons:
//   Songs (the bar-loop player + the song tutorial's "Loop this part"), Charts (Play all, Play it
//   in), Voice (Record, Play take, Hear the notes), Circle practice, the Woodshed (a classic run
//   and a guided performance), the MIDI page's Player (only while a file is open) and the Beat Pad.
// For each: state() before; play() -> the page's own button shows it and the run really runs;
// pause() where there is one; stop(); record() where there is one; 'transport:changed' each time;
// and App.emit('transport:claim', { owner: 'master' }) (the top bar's Stop) stops it.
// Voice records from Chromium's fake microphone, as suite vocal does. Nothing here looks at the
// time of day.
const { chromium } = require('playwright');
const env = require('./env');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }
const J = JSON.stringify;

const TAB = ['e|--0--1--3--5--|--0--1--3--5--|', 'B|--------------|--------------|', 'G|--------------|--------------|', 'D|--------------|--------------|', 'A|--------------|--------------|', 'E|--------------|--------------|'].join('\n');
// a saved song file for the song tutorial: C Am F G, one bar each at 120 BPM, six times round
const LIST = [];
for (let r = 0; r < 6; r++) ['0:maj', '9:min', '5:maj', '7:maj'].forEach((c, i) => LIST.push([(r * 4 + i) * 20, c]));
const SONGFILE = { t1: { id: 't1', title: 'Transport song', artist: 'Suite', end: 48, key: null, bpm: 120, list: LIST } };

// helpers that live in the page
function helpers() {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const until = async (fn, ms) => { const t0 = performance.now(); for (;;) { let v = null; try { v = fn(); } catch (e) { v = null; } if (v) return v; if (performance.now() - t0 > (ms || 6000)) return null; await sleep(10); } };
  window.__sleep = sleep; window.__until = until;
  window.__q = s => document.querySelector(s);
  window.__txt = s => { const e = document.querySelector(s); return e ? e.textContent.trim() : null; };
  window.__tp = p => { const m = App.moduleOf(p); return m ? m.transport : undefined; };
  window.__st = p => { const s = __tp(p).state(); return (s.playing ? 'P' : '-') + (s.paused ? 'H' : '-') + (s.recording ? 'R' : '-'); };
  window.__label = p => { const l = __tp(p).label; return typeof l === 'function' ? l() : l; };
  window.__can = (p, k) => { const t = __tp(p); return typeof t[k] === 'function' ? !!t[k]() : null; };
  window.__chg = {};
  window.__n = p => window.__chg[p] || 0;
  window.__toast = () => { const t = document.getElementById('app-toast'); return t && !t.hidden ? t.textContent : ''; };
  window.__master = () => App.emit('transport:claim', { owner: 'master' });
  // what really comes out of the app (the master output): the loudest sample since the last take()
  window.__listen = () => {
    const c = App.getAudio(), an = c.createAnalyser(); an.fftSize = 512; c.destination.connect(an);
    const buf = new Float32Array(an.fftSize); let peak = 0;
    const id = setInterval(() => { an.getFloatTimeDomainData(buf); for (let i = 0; i < buf.length; i++) { const v = Math.abs(buf[i]); if (v > peak) peak = v; } }, 3);
    return { take: () => { const p = peak; peak = 0; return p; }, stop: () => { clearInterval(id); try { c.destination.disconnect(an); } catch (e) { /* gone */ } } };
  };
  // wait until nothing has sounded for `ms` (the last chord of an earlier block rings out first)
  window.__settle = async (L, ms, max) => {
    const t0 = performance.now(); let q = 0; L.take();
    while (performance.now() - t0 < max) { await sleep(100); if (L.take() < 0.0005) { q += 100; if (q >= ms) return true; } else q = 0; }
    return false;
  };
}
function fakeMidi() {
  window.__sent = [];
  const out = { id: 'out-modx', name: 'MODX-1', state: 'connected', send: b => window.__sent.push(Array.from(b)) };
  const inp = { id: 'in-modx', name: 'MODX-1', state: 'connected', onmidimessage: null };
  navigator.requestMIDIAccess = () => Promise.resolve({ inputs: new Map([['in-modx', inp]]), outputs: new Map([['out-modx', out]]), sysexEnabled: true, onstatechange: null });
}

async function boot(browser, o) {
  o = o || {};
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript(seed => {
    if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1');
    ['help.seen', 'help.done', 'qz.landed'].forEach(k => localStorage.setItem('guitarlab.' + k, 'true'));
    for (const k in seed) localStorage.setItem('guitarlab.' + k, JSON.stringify(seed[k]));
  }, Object.assign({ 'met.bpm': 120, 'lights.on': false }, o.seed || {}));
  await ctx.addInitScript(helpers);
  if (o.midi) await ctx.addInitScript(fakeMidi);
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(env.URL);
  await page.waitForFunction(o.midi ? () => window.App && App.active && App.midi && App.midi.ready && App.midi.hasOutput : () => window.App && App.active);
  await page.evaluate(async () => {
    App.on('transport:changed', d => { const p = d && d.page; window.__chg[p] = (window.__chg[p] || 0) + 1; });
    const c = App.getAudio(); try { c.resume(); } catch (e) { /* runs already */ }
    await __until(() => c.state === 'running', 5000);
  });
  return { ctx, page, errs };
}

(async () => {
  const browser = await chromium.launch({
    executablePath: env.CHROMIUM,
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required']
  });

  // ==========================================================================================
  let { ctx, page, errs } = await boot(browser, { seed: { 'sgt.songs': SONGFILE } });

  console.log('# every page of this suite hands a transport over');
  const have = await page.evaluate(() => {
    const o = {};
    ['songs', 'chart', 'vocal', 'theory', 'shed', 'beatpad'].forEach(p => {
      const t = __tp(p);
      o[p] = !!t && typeof t.state === 'function' && typeof t.play === 'function' && typeof t.stop === 'function' && (typeof t.label === 'string' || typeof t.label === 'function');
    });
    o.midihub = __tp('midihub');
    o.pause = ['songs', 'chart', 'vocal', 'theory', 'shed', 'beatpad'].filter(p => typeof __tp(p).pause === 'function').join(' ');
    o.record = ['songs', 'chart', 'vocal', 'theory', 'shed', 'beatpad'].filter(p => typeof __tp(p).record === 'function').join(' ');
    o.idle = ['songs', 'chart', 'vocal', 'theory', 'shed', 'beatpad'].map(p => __st(p)).join(' ');
    return o;
  });
  ok(have.songs && have.chart && have.vocal && have.theory && have.shed && have.beatpad, 'Songs, Charts, Voice, Circle, Woodshed and Beat Pad each give label + state + play + stop: ' + J(have));
  ok(have.midihub === null, 'the MIDI page gives none while its Player has no file open');
  ok(have.pause === 'songs shed', 'pause only where the page can pause (Songs, a guided performance in the Woodshed): ' + have.pause);
  ok(have.record === 'chart vocal beatpad', 'record only where the page records (Charts, Voice, Beat Pad): ' + have.record);
  ok(have.idle === '--- --- --- --- --- ---', 'nothing plays, is paused or records when the app opens: ' + have.idle);

  // ------------------------------------------------------------------------------------------
  console.log('# Songs: nothing loaded');
  const s0 = await page.evaluate(async () => {
    App.switchTo('songs'); await __sleep(250);
    const o = { st: __st('songs'), can: __can('songs', 'canPlay'), label: __label('songs'), n: __n('songs') };
    __tp('songs').play(); await __sleep(30);
    o.toast = __toast(); o.after = __st('songs'); o.n2 = __n('songs');
    return o;
  });
  ok(s0.st === '---' && s0.can === false, 'no song and no song tutorial: canPlay() says there is nothing to play (the top bar plays the click then)');
  ok(s0.toast === 'Load a song first' && s0.after === '---' && s0.n2 === s0.n, 'play() only says what to do, nothing starts: ' + J(s0));

  console.log('# Songs: the song tutorial\'s "Loop this part" (no song in the player)');
  const lp = await page.evaluate(async () => {
    const o = {};
    App.songTutor.load('t1');
    await __until(() => __q('#sgt-card [data-sgt="loop"]'), 4000);
    o.card = !!__q('#sgt-card [data-sgt="loop"]');
    const tg = App.songTutor.loopTarget();
    o.target = tg; o.label = __label('songs'); o.can = __can('songs', 'canPlay'); o.st = __st('songs');
    let n = __n('songs');
    __tp('songs').play(); await __sleep(120);
    o.play = { st: __st('songs'), loop: App.songTutor.state().loop, btn: __txt('#sgt-card [data-sgt="loop"][data-part="' + tg.part + '"]'), n: __n('songs') - n, canPause: __can('songs', 'canPause'), label: __label('songs') };
    n = __n('songs');
    __tp('songs').play(); await __sleep(40);
    o.again = { loop: App.songTutor.state().loop, n: __n('songs') - n };
    await __sleep(500);
    o.runs = App.songTutor.state().loop && App.songTutor.state().loop.i > 0;
    n = __n('songs');
    __tp('songs').stop(); await __sleep(40);
    o.stop = { st: __st('songs'), loop: App.songTutor.state().loop, btn: __txt('#sgt-card [data-sgt="loop"][data-part="' + tg.part + '"]'), n: __n('songs') - n };
    // the page's own button, then the top bar's Stop
    n = __n('songs');
    __q('#sgt-card [data-sgt="loop"][data-part="' + tg.part + '"]').click(); await __sleep(60);
    o.own = { st: __st('songs'), n: __n('songs') - n };
    n = __n('songs');
    __tp('songs').pause(); await __sleep(40);
    o.pause = { st: __st('songs'), loop: App.songTutor.state().loop };
    __q('#sgt-card [data-sgt="loop"][data-part="' + tg.part + '"]').click(); await __sleep(60);
    n = __n('songs');
    __master(); await __sleep(40);
    o.master = { st: __st('songs'), loop: App.songTutor.state().loop, n: __n('songs') - n };
    return o;
  });
  ok(lp.card && lp.target && lp.target.on === false && lp.can === true, 'a saved song on the tutorial card: there is something to play: ' + J(lp.target));
  ok(/ loop$/.test(lp.label) && lp.label === (lp.target.name ? lp.target.name + ' loop' : 'Part loop'), 'the label names the part Play will loop: ' + lp.label);
  ok(lp.play.st === 'P--' && lp.play.loop && lp.play.loop.part === lp.target.part && /Stop/.test(lp.play.btn) && lp.play.n === 1, 'play() = Loop this part: the part\'s own button says Stop, one "changed": ' + J(lp.play));
  ok(lp.play.canPause === false && / loop$/.test(lp.play.label), 'a part loop cannot pause (canPause() false): the top bar stops it instead');
  ok(lp.again.loop && lp.again.n === 0, 'play() while it loops starts nothing again');
  ok(lp.runs, 'the loop really runs (it moved on to its next chord)');
  ok(lp.stop.st === '---' && lp.stop.loop === null && /Loop this part/.test(lp.stop.btn) && lp.stop.n === 1, 'stop() ends it: ' + J(lp.stop));
  ok(lp.own.st === 'P--' && lp.own.n === 1, 'the page\'s own Loop button: state() says playing, "changed" was sent');
  ok(lp.pause.st === '---' && lp.pause.loop === null, 'pause() on a part loop stops it');
  ok(lp.master.st === '---' && lp.master.loop === null && lp.master.n === 1, 'the top bar\'s Stop (transport:claim master) stops the loop: ' + J(lp.master));

  console.log('# Songs: the bar-loop player');
  const sg = await page.evaluate(async (tab) => {
    const o = {}, tp = () => __tp('songs');
    __q('#sg-paste').value = tab; __q('#sg-parse').click(); await __sleep(150);
    o.loaded = !!(App.songs.current && App.songs.current.steps.length);
    o.before = { st: __st('songs'), label: __label('songs'), name: App.songs.current && App.songs.current.name, can: __can('songs', 'canPlay'), canPause: __can('songs', 'canPause'), btn: __txt('#sg-play') };
    let n = __n('songs');
    tp().play(); await __sleep(60);
    o.play = { st: __st('songs'), btn: __txt('#sg-play'), n: __n('songs') - n };
    await __until(() => __q('#sg-tabout .now'), 3000);
    o.runs = !!__q('#sg-tabout .now');
    n = __n('songs'); tp().play(); await __sleep(30);
    o.again = __n('songs') - n;
    n = __n('songs');
    tp().pause(); await __sleep(40);
    o.pause = { st: __st('songs'), btn: __txt('#sg-play'), n: __n('songs') - n };
    n = __n('songs');
    tp().play(); await __sleep(60);
    o.resume = { st: __st('songs'), btn: __txt('#sg-play'), n: __n('songs') - n };
    n = __n('songs');
    tp().stop(); await __sleep(40);
    o.stop = { st: __st('songs'), btn: __txt('#sg-play'), now: !!__q('#sg-tabout .now'), n: __n('songs') - n };
    // the page's own button says so too
    n = __n('songs');
    __q('#sg-play').click(); await __sleep(60);
    o.own = { st: __st('songs'), n: __n('songs') - n };
    // another transport's claim leaves the song alone (the click may run along, as before) ...
    App.emit('transport:claim', { owner: 'met' }); await __sleep(30);
    o.met = __st('songs');
    // ... the top bar's Stop does not
    n = __n('songs');
    __master(); await __sleep(40);
    o.master = { st: __st('songs'), btn: __txt('#sg-play'), n: __n('songs') - n };
    // paused, then the top bar's Stop: back to the start, nothing left paused
    tp().play(); await __sleep(200); tp().pause(); await __sleep(30);
    o.held = __st('songs');
    __master(); await __sleep(30);
    o.heldMaster = __st('songs');
    // leaving the page pauses the song (as before); away from it play() starts nothing
    tp().play(); await __sleep(150);
    n = __n('songs');
    App.switchTo('fretboard'); await __sleep(150);
    o.left = { st: __st('songs'), n: __n('songs') - n };
    tp().play(); await __sleep(60);
    o.away = __st('songs');
    tp().stop(); await __sleep(30);
    o.awayStop = __st('songs');
    App.switchTo('songs'); await __sleep(150);
    return o;
  }, TAB);
  ok(sg.loaded && sg.before.st === '---' && sg.before.can === true && sg.before.canPause === true && sg.before.label === sg.before.name && !!sg.before.name, 'a loaded song: idle, can play, can pause, the label is the song\'s name: ' + J(sg.before));
  ok(sg.play.st === 'P--' && /Pause/.test(sg.play.btn) && sg.play.n === 1, 'play() = the Play button: it says Pause, one "changed": ' + J(sg.play));
  ok(sg.runs, 'the player really runs (a step of the tab is marked)');
  ok(sg.again === 0, 'play() while it plays changes nothing');
  ok(sg.pause.st === '-H-' && /Play/.test(sg.pause.btn) && sg.pause.n === 1, 'pause(): paused, the button says Play: ' + J(sg.pause));
  ok(sg.resume.st === 'P--' && /Pause/.test(sg.resume.btn) && sg.resume.n === 1, 'play() again goes on: ' + J(sg.resume));
  ok(sg.stop.st === '---' && /Play/.test(sg.stop.btn) && !sg.stop.now && sg.stop.n === 1, 'stop(): back to the start, not paused, ONE "changed": ' + J(sg.stop));
  ok(sg.own.st === 'P--' && sg.own.n === 1, 'the page\'s own Play button: state() follows, "changed" was sent');
  ok(sg.met === 'P--', 'the metronome\'s claim does not stop the song (the click runs along as before)');
  ok(sg.master.st === '---' && /Play/.test(sg.master.btn) && sg.master.n === 1, 'the top bar\'s Stop stops it: ' + J(sg.master));
  ok(sg.held === '-H-' && sg.heldMaster === '---', 'a paused song goes back to the start on the top bar\'s Stop: ' + sg.held + ' -> ' + sg.heldMaster);
  ok(sg.left.st === '-H-' && sg.left.n === 1 && sg.away === '-H-' && sg.awayStop === '---', 'leaving the page pauses the song and says so; away from it play() starts nothing, stop() still works: ' + J(sg.left) + ' ' + sg.away + ' ' + sg.awayStop);

  // ------------------------------------------------------------------------------------------
  console.log('# Charts: Play all, Play it in');
  const cc = await page.evaluate(async () => {
    const o = {}, tp = () => __tp('chart'), C = SLChart;
    App.store.set('met.bpm', 240);                       // one bar = 1 s
    App.switchTo('chart'); await __sleep(250);
    o.before = { st: __st('chart'), label: __label('chart'), title: C.chart().title, rec: __can('chart', 'canRecord'), btn: __txt('#cc-playall') };
    let n = __n('chart');
    tp().play(); await __sleep(40);
    o.empty = { st: __st('chart'), toast: __toast(), n: __n('chart') - n };
    C.tool('dot'); [48, 52, 55].forEach(m => C.tap(0, m)); [53, 57, 60].forEach(m => C.tap(1, m)); [55, 59, 62].forEach(m => C.tap(2, m));
    n = __n('chart');
    tp().play(); await __sleep(60);
    o.play = { st: __st('chart'), btn: __txt('#cc-playall'), sel: C.sel(), n: __n('chart') - n };
    n = __n('chart'); tp().play(); await __sleep(30);
    o.again = { st: __st('chart'), n: __n('chart') - n };
    await __until(() => C.sel() === 1, 3000);
    o.runs = C.sel() === 1;
    n = __n('chart');
    tp().stop(); await __sleep(40);
    o.stop = { st: __st('chart'), btn: __txt('#cc-playall'), n: __n('chart') - n };
    // Record = Play it in
    n = __n('chart');
    tp().record(); await __sleep(40);
    o.rec = { st: __st('chart'), chip: __q('#cc-listen').className, n: __n('chart') - n };
    C.select(3);
    App.emit('midi:note', { on: true, midi: 64, vel: 90 });
    o.dot = C.chart().cards[3].notes.map(x => x.m);
    n = __n('chart');
    tp().record(); await __sleep(40);
    o.recOff = { st: __st('chart'), chip: __q('#cc-listen').className, n: __n('chart') - n };
    // the chip itself
    n = __n('chart');
    __q('#cc-listen').click(); await __sleep(30);
    o.chip = { st: __st('chart'), n: __n('chart') - n };
    tp().stop(); await __sleep(30);
    o.stopRec = __st('chart');
    // both on, then stop(): ONE change
    tp().record(); tp().play(); await __sleep(60);
    o.both = __st('chart');
    n = __n('chart');
    tp().stop(); await __sleep(40);
    o.stopBoth = { st: __st('chart'), n: __n('chart') - n };
    // both on, then the top bar's Stop
    tp().record(); tp().play(); await __sleep(60);
    n = __n('chart');
    __master(); await __sleep(40);
    o.master = { st: __st('chart'), btn: __txt('#cc-playall'), n: __n('chart') - n };
    // another transport's claim stops Play all only (as before)
    tp().record(); tp().play(); await __sleep(60);
    App.emit('transport:claim', { owner: 'met' }); await __sleep(40);
    o.met = __st('chart');
    // both are this page's: leaving ends them, as ONE change
    tp().play(); await __sleep(60);
    o.both2 = __st('chart');
    n = __n('chart');
    App.switchTo('songs'); await __sleep(150);
    o.away = { st: __st('chart'), rec: __can('chart', 'canRecord'), n: __n('chart') - n };
    tp().record(); tp().play(); await __sleep(40);
    o.awayRec = __st('chart');
    App.store.set('met.bpm', 120);
    return o;
  });
  ok(cc.before.st === '---' && cc.before.label === (cc.before.title || 'Chord chart') && cc.before.rec === true && /Play all/.test(cc.before.btn), 'Charts: idle, the label is the chart\'s name, it can record: ' + J(cc.before));
  ok(cc.empty.st === '---' && /dots/.test(cc.empty.toast) && cc.empty.n === 0, 'an empty chart: play() says to put dots on first: ' + J(cc.empty));
  ok(cc.play.st === 'P--' && /Stop/.test(cc.play.btn) && cc.play.sel === 0 && cc.play.n === 1, 'play() = Play all: the button says Stop: ' + J(cc.play));
  ok(cc.again.st === 'P--' && cc.again.n === 0, 'play() while it plays does not stop it (the button is a switch, play() is not)');
  ok(cc.runs, 'it really runs: the second keyboard is up after a bar');
  ok(cc.stop.st === '---' && /Play all/.test(cc.stop.btn) && cc.stop.n === 1, 'stop(): ' + J(cc.stop));
  ok(cc.rec.st === '--R' && /active|primary|on/.test(cc.rec.chip) && cc.rec.n === 1, 'record() = Play it in on: ' + J(cc.rec));
  ok(J(cc.dot) === '[64]', 'and a played note drops a dot: ' + J(cc.dot));
  ok(cc.recOff.st === '---' && cc.recOff.chip !== cc.rec.chip && cc.recOff.n === 1, 'record() again = off: ' + J(cc.recOff));
  ok(cc.chip.st === '--R' && cc.chip.n === 1 && cc.stopRec === '---', 'the page\'s own Play it in button: state() follows; stop() ends it');
  ok(cc.both === 'P-R' && cc.stopBoth.st === '---' && cc.stopBoth.n === 1, 'both on: stop() ends Play all and Play it in as ONE change: ' + J(cc.stopBoth));
  ok(cc.master.st === '---' && /Play all/.test(cc.master.btn) && cc.master.n === 1, 'the top bar\'s Stop ends both too, as one change: ' + J(cc.master));
  ok(cc.met === '--R', 'another transport\'s claim stops Play all only, Play it in stays (as before): ' + cc.met);
  ok(cc.both2 === 'P-R' && cc.away.st === '---' && cc.away.rec === false && cc.away.n === 1 && cc.awayRec === '---', 'leaving the page ends both as one change; away from it record() and play() do nothing: ' + J(cc.away));

  // ------------------------------------------------------------------------------------------
  console.log('# Voice: Hear the notes (no take yet), on time and taken back by Stop');
  const vh = await page.evaluate(async () => {
    const o = {}, tp = () => __tp('vocal');
    App.keys.warm();
    o.bank = !!(await __until(() => App.keys.ready(), 20000));
    App.switchTo('vocal'); await __sleep(300);
    o.before = { st: __st('vocal'), label: __label('vocal'), rec: __can('vocal', 'canRecord'), pause: typeof tp().pause, playBtn: __q('#vx-play').disabled };
    const calls = [], orig = App.keys.play;
    App.keys.play = function (m, when) { calls.push(when); return orig.apply(this, arguments); };
    const L = __listen();
    o.settled = await __settle(L, 400, 8000);
    let n = __n('vocal');
    const clock = App.getAudio().currentTime;
    tp().play(); await __sleep(30);
    App.keys.play = orig;
    o.play = { st: __st('vocal'), hearing: SLVocal.hearing, n: __n('vocal') - n, notes: calls.length, first: calls[0], last: calls[calls.length - 1], clock };
    await __sleep(500);
    o.loud = L.take();
    n = __n('vocal');
    tp().stop(); await __sleep(150);
    o.stop = { st: __st('vocal'), hearing: SLVocal.hearing, n: __n('vocal') - n };
    L.take(); await __sleep(1200);
    o.quiet = L.take();
    // the page's own button, then the top bar's Stop
    n = __n('vocal');
    __q('#vx-hear').click(); await __sleep(60);
    o.own = { st: __st('vocal'), n: __n('vocal') - n };
    n = __n('vocal');
    __master(); await __sleep(60);
    o.master = { st: __st('vocal'), hearing: SLVocal.hearing, n: __n('vocal') - n };
    L.stop();
    // nothing to hear: My notes before any were played in, and a Spotify song (the song is the guide)
    __q('#vx-mode [data-v="mine"]').click(); await __sleep(80);
    tp().play(); await __sleep(40);
    o.mine = { st: __st('vocal'), toast: __toast(), label: __label('vocal') };
    const sg = __q('#vx-mode [data-v="song"]');
    o.hasSong = !!sg;
    if (sg) {
      n = __n('vocal');
      sg.click(); await __sleep(80);
      o.song = { label: __label('vocal'), n: __n('vocal') - n, rec: __can('vocal', 'canRecord') };
      tp().play(); await __sleep(40);
      o.song.st = __st('vocal'); o.song.toast = __toast();
    }
    __q('#vx-mode [data-v="scale"]').click(); await __sleep(80);
    return o;
  });
  ok(vh.before.st === '---' && vh.before.label === 'The notes to sing' && vh.before.rec === true && vh.before.pause === 'undefined' && vh.before.playBtn === true, 'Voice with no take: idle, Play = the notes to sing, it can record, no pause: ' + J(vh.before));
  ok(vh.play.st === 'P--' && vh.play.hearing && vh.play.n === 1 && vh.play.notes >= 3, 'play() = Hear the notes: ' + J(vh.play));
  ok(vh.bank && vh.play.first >= 0 && vh.play.first < 0.5 && vh.play.last < 20 && vh.play.clock > 1, 'the notes start NOW (the piano is told seconds from now, not the clock time ' + (vh.play.clock || 0).toFixed(1) + ' s): first in ' + vh.play.first + ' s, last in ' + vh.play.last + ' s');
  ok(vh.loud > 0.003, 'the notes sound (' + (vh.loud || 0).toFixed(4) + ')');
  ok(vh.stop.st === '---' && !vh.stop.hearing && vh.stop.n === 1, 'stop(): ' + J(vh.stop));
  ok(vh.settled && vh.quiet < 0.002, 'and the notes that were still to come never sound (' + (vh.quiet || 0).toFixed(5) + ')');
  ok(vh.own.st === 'P--' && vh.own.n === 1, 'the page\'s own Hear the notes button: state() says playing');
  ok(vh.master.st === '---' && !vh.master.hearing && vh.master.n === 1, 'the top bar\'s Stop ends it: ' + J(vh.master));
  ok(vh.mine.st === '---' && /notes in first/.test(vh.mine.toast), 'My notes with none played in: play() says so: ' + J(vh.mine));
  ok(vh.hasSong && vh.song.label === 'Voice take' && vh.song.n === 1 && vh.song.rec === true && vh.song.st === '---' && /record a take first/.test(vh.song.toast), 'Spotify song: nothing to hear, Record stays, the label changed and said so: ' + J(vh.song));

  console.log('# Voice: Record (Chromium\'s fake microphone), Play take, Stop');
  await page.click('#vx-mode [data-v="free"]');
  const vr = await page.evaluate(async () => {
    const o = {}, tp = () => __tp('vocal');
    let n = __n('vocal');
    tp().record();
    o.started = !!(await __until(() => SLVocal.recording, 8000));
    await __sleep(60);
    o.rec = { st: __st('vocal'), btn: __txt('#vx-rec span'), pressed: __q('#vx-rec').getAttribute('aria-pressed'), listening: SLVocal.listening, n: __n('vocal') - n };
    tp().play(); await __sleep(60);
    o.playWhileRec = { st: __st('vocal'), rec: SLVocal.recording };
    await __sleep(1300);
    n = __n('vocal');
    tp().record(); await __sleep(150);
    o.done = { st: __st('vocal'), takes: SLVocal.takes.length, secs: SLVocal.takes[0] ? SLVocal.takes[0].pcm.length / SLVocal.takes[0].sr : 0, btn: __txt('#vx-rec span'), n: __n('vocal') - n, label: __label('vocal'), playBtn: __q('#vx-play').disabled };
    // Play = Play take
    n = __n('vocal');
    tp().play(); await __sleep(150);
    o.play = { st: __st('vocal'), btn: __txt('#vx-play'), n: __n('vocal') - n };
    n = __n('vocal');
    tp().stop(); await __sleep(60);
    o.stop = { st: __st('vocal'), btn: __txt('#vx-play'), n: __n('vocal') - n };
    // the top bar's Stop while the take plays
    tp().play(); await __sleep(150);
    n = __n('vocal');
    __master(); await __sleep(60);
    o.masterPlay = { st: __st('vocal'), btn: __txt('#vx-play'), n: __n('vocal') - n };
    // the take ends by itself: the page says so
    tp().play(); await __sleep(100);
    n = __n('vocal');
    await __until(() => __st('vocal') === '---', 5000);
    o.ended = { st: __st('vocal'), n: __n('vocal') - n };
    // stop() ends a running take (it is kept and scored)
    tp().record(); await __until(() => SLVocal.recording, 5000); await __sleep(700);
    n = __n('vocal');
    tp().stop(); await __sleep(150);
    o.stopRec = { st: __st('vocal'), takes: SLVocal.takes.length, n: __n('vocal') - n };
    // the page's own Record button, then the top bar's Stop
    n = __n('vocal');
    __q('#vx-rec').click(); await __until(() => SLVocal.recording, 5000); await __sleep(60);
    o.own = { st: __st('vocal'), n: __n('vocal') - n };
    await __sleep(700);
    n = __n('vocal');
    __master(); await __sleep(150);
    o.master = { st: __st('vocal'), takes: SLVocal.takes.length, rec: SLVocal.recording, n: __n('vocal') - n };
    // away from the page: nothing records, record() and play() do nothing
    App.switchTo('songs'); await __sleep(200);
    o.away = { st: __st('vocal'), rec: __can('vocal', 'canRecord'), listening: SLVocal.listening };
    tp().record(); tp().play(); await __sleep(200);
    o.awayAfter = { st: __st('vocal'), rec: SLVocal.recording, listening: SLVocal.listening };
    return o;
  });
  ok(vr.started && vr.rec.st === '--R' && vr.rec.btn === 'Stop' && vr.rec.pressed === 'true' && vr.rec.listening && vr.rec.n >= 1, 'record() = the Record button: the input opens, the take runs, the button says Stop: ' + J(vr.rec));
  ok(vr.playWhileRec.st === '--R' && vr.playWhileRec.rec, 'play() never cuts a take that is being sung');
  ok(vr.done.st === '---' && vr.done.takes === 1 && vr.done.secs > 0.7 && vr.done.btn === 'Record' && vr.done.n >= 1, 'record() again ends the take and keeps it (' + (vr.done.secs || 0).toFixed(2) + ' s): ' + J(vr.done));
  ok(vr.done.label === 'Your take' && vr.done.playBtn === false, 'now Play is "Your take"');
  ok(vr.play.st === 'P--' && /Stop/.test(vr.play.btn) && vr.play.n === 1, 'play() = Play take: its button says Stop: ' + J(vr.play));
  ok(vr.stop.st === '---' && /Play take/.test(vr.stop.btn) && vr.stop.n === 1, 'stop(): ' + J(vr.stop));
  ok(vr.masterPlay.st === '---' && /Play take/.test(vr.masterPlay.btn) && vr.masterPlay.n === 1, 'the top bar\'s Stop stops a take that plays: ' + J(vr.masterPlay));
  ok(vr.ended.st === '---' && vr.ended.n === 1, 'a take that plays to its end says "changed" by itself: ' + J(vr.ended));
  ok(vr.stopRec.st === '---' && vr.stopRec.takes === 2 && vr.stopRec.n >= 1, 'stop() ends a running take, and it is kept: ' + J(vr.stopRec));
  ok(vr.own.st === '--R' && vr.own.n >= 1, 'the page\'s own Record button: state() says recording');
  ok(vr.master.st === '---' && !vr.master.rec && vr.master.takes === 3 && vr.master.n >= 1, 'the top bar\'s Stop ends the take (kept): ' + J(vr.master));
  ok(vr.away.st === '---' && vr.away.rec === false && !vr.away.listening && vr.awayAfter.st === '---' && !vr.awayAfter.rec && !vr.awayAfter.listening, 'away from Voice nothing listens or records, whatever is called: ' + J(vr.away) + ' ' + J(vr.awayAfter));

  // ------------------------------------------------------------------------------------------
  console.log('# Circle practice');
  const ci = await page.evaluate(async () => {
    const o = {}, tp = () => __tp('theory'), met = () => App.metronome.running();
    App.switchTo('theory'); await __sleep(250);
    o.before = { st: __st('theory'), label: __label('theory'), btn: __txt('#th-cp-go'), met: met(), pause: typeof tp().pause };
    let n = __n('theory');
    tp().play(); await __sleep(120);
    o.play = { st: __st('theory'), btn: __txt('#th-cp-go'), met: met(), n: __n('theory') - n };
    n = __n('theory'); tp().play(); await __sleep(30);
    o.again = { st: __st('theory'), n: __n('theory') - n };
    n = __n('theory');
    tp().stop(); await __sleep(60);
    o.stop = { st: __st('theory'), btn: __txt('#th-cp-go'), met: met(), n: __n('theory') - n };
    // the click ran before the drill: Stop ends the drill only
    App.emit('met:toggle', {}); await __sleep(80);
    o.clickFirst = met();
    tp().play(); await __sleep(80);
    o.joined = { st: __st('theory'), met: met() };
    tp().stop(); await __sleep(60);
    o.stopJoined = { st: __st('theory'), met: met() };
    App.metronome.stop(); await __sleep(60);
    // the page's own button: on, and off again (it leaves the click on, as before)
    n = __n('theory');
    __q('#th-cp-go').click(); await __sleep(80);
    o.own = { st: __st('theory'), met: met(), n: __n('theory') - n };
    n = __n('theory');
    __q('#th-cp-go').click(); await __sleep(60);
    o.ownOff = { st: __st('theory'), met: met(), n: __n('theory') - n };
    App.metronome.stop(); await __sleep(60);
    // it keeps going on another page; the top bar's Stop ends it there
    tp().play(); await __sleep(80);
    App.switchTo('fretboard'); await __sleep(150);
    o.elsewhere = __st('theory');
    n = __n('theory');
    __master(); await __sleep(120);
    o.master = { st: __st('theory'), n: __n('theory') - n };
    if (met()) App.metronome.stop();
    await __sleep(60);
    // the click stopping ends the drill (as before), and says so
    App.switchTo('theory'); await __sleep(100);
    tp().play(); await __sleep(150);
    n = __n('theory');
    App.metronome.stop(); await __sleep(80);
    o.metStop = { st: __st('theory'), btn: __txt('#th-cp-go'), n: __n('theory') - n };
    return o;
  });
  ok(ci.before.st === '---' && ci.before.label === 'Circle practice' && /Start circle practice/.test(ci.before.btn) && !ci.before.met && ci.before.pause === 'undefined', 'Circle: idle, no pause: ' + J(ci.before));
  ok(ci.play.st === 'P--' && /Stop circle practice/.test(ci.play.btn) && ci.play.met && ci.play.n === 1, 'play() = Start circle practice: the click runs, the button says Stop: ' + J(ci.play));
  ok(ci.again.st === 'P--' && ci.again.n === 0, 'play() while it runs does not switch it off');
  ok(ci.stop.st === '---' && /Start circle practice/.test(ci.stop.btn) && !ci.stop.met && ci.stop.n === 1, 'stop() ends what play() started: the drill AND the click it started: ' + J(ci.stop));
  ok(ci.clickFirst && ci.joined.st === 'P--' && ci.joined.met && ci.stopJoined.st === '---' && ci.stopJoined.met, 'a click that ran before the drill keeps running after stop(): ' + J(ci.stopJoined));
  ok(ci.own.st === 'P--' && ci.own.met && ci.own.n === 1, 'the page\'s own button: state() follows');
  ok(ci.ownOff.st === '---' && ci.ownOff.met && ci.ownOff.n === 1, 'the page\'s own button off: the drill ends, the click stays on (as before): ' + J(ci.ownOff));
  ok(ci.elsewhere === 'P--' && ci.master.st === '---' && ci.master.n === 1, 'it goes on over other pages; the top bar\'s Stop ends it: ' + J(ci.master));
  ok(ci.metStop.st === '---' && /Start circle practice/.test(ci.metStop.btn) && ci.metStop.n === 1, 'the click stopped = the drill is over, and "changed" was sent: ' + J(ci.metStop));

  ok(errs.length === 0, 'no page errors (Songs, Charts, Voice, Circle): ' + errs.join(' | '));
  await ctx.close();

  // ==========================================================================================
  ({ ctx, page, errs } = await boot(browser, { midi: true, seed: { 'midi.wanted': true } }));

  console.log('# Woodshed: a classic run');
  const ws = await page.evaluate(async () => {
    const o = {}, tp = () => __tp('shed'), WS = () => Woodshed.session;
    const busy = () => { const S = WS(); return !!(S && S.running && S.timer); };
    Woodshed.addScore(Woodshed.importTrack({ name: 'Transport run', notes: [48, 50, 52, 53, 55, 57, 59, 60].map((m, i) => ({ m, t: i, d: 0.9, v: 96 })) }));
    App.switchTo('shed'); await __sleep(250);
    o.lib = { st: __st('shed'), can: __can('shed', 'canPlay'), view: Woodshed.view };
    let n = __n('shed');
    tp().play(); await __sleep(30);
    o.libPlay = { toast: __toast(), view: Woodshed.view, n: __n('shed') - n };
    const row = Array.from(document.querySelectorAll('#ws-lib [data-wsid]')).find(r => r.querySelector('b').textContent === 'Transport run');
    n = __n('shed');
    row.querySelector('[data-wsplay="run"]').click(); await __sleep(100);
    o.open = { st: __st('shed'), can: __can('shed', 'canPlay'), canPause: __can('shed', 'canPause'), label: __label('shed'), view: Woodshed.view, go: !!__q('#ws-go'), n: __n('shed') - n };
    n = __n('shed');
    tp().play(); await __sleep(60);
    const id1 = WS().xpSession;
    o.play = { st: __st('shed'), busy: busy(), countIn: WS().startT > App.getAudio().currentTime, n: __n('shed') - n };
    n = __n('shed'); tp().play(); await __sleep(30);
    o.again = { same: WS().xpSession === id1, n: __n('shed') - n };
    n = __n('shed');
    tp().stop(); await __sleep(40);
    o.stop = { st: __st('shed'), busy: busy(), view: Woodshed.view, n: __n('shed') - n };
    // the page's own button
    n = __n('shed');
    __q('#ws-go').click(); await __sleep(60);
    o.own = { st: __st('shed'), n: __n('shed') - n };
    // another transport's claim leaves the run alone (as before), the top bar's Stop ends it
    App.emit('transport:claim', { owner: 'jam' }); await __sleep(30);
    o.jam = __st('shed');
    n = __n('shed');
    __master(); await __sleep(40);
    o.master = { st: __st('shed'), busy: busy(), view: Woodshed.view, n: __n('shed') - n };
    // a run that ends by itself: the report shows, Play = Again
    tp().play(); await __sleep(60);
    n = __n('shed');
    WS().startT = App.getAudio().currentTime - 200;      // the clock ran past the end
    await __until(() => Woodshed.view === 'report', 4000);
    o.report = { view: Woodshed.view, st: __st('shed'), can: __can('shed', 'canPlay'), n: __n('shed') - n };
    tp().play(); await __sleep(40);
    o.guard = Woodshed.view;                                // the score just appeared: let it show
    await __sleep(650);
    tp().play(); await __sleep(80);
    o.againRun = { view: Woodshed.view, st: __st('shed') };
    tp().stop(); await __sleep(30);
    // away from the page: play() starts nothing
    App.switchTo('songs'); await __sleep(150);
    tp().play(); await __sleep(40);
    o.away = { st: __st('shed'), busy: busy() };
    return o;
  });
  ok(ws.lib.st === '---' && ws.lib.can === false && ws.lib.view === 'lib', 'the library: nothing to play (canPlay() false): ' + J(ws.lib));
  ok(/Pick something/.test(ws.libPlay.toast) && ws.libPlay.view === 'lib' && ws.libPlay.n === 0, 'play() there only says what to do: ' + J(ws.libPlay));
  ok(ws.open.st === '---' && ws.open.can === true && ws.open.canPause === false && ws.open.label === 'Transport run' && ws.open.view === 'session' && ws.open.go && ws.open.n >= 1, 'a session is set up: can play, cannot pause, the label is the piece: ' + J(ws.open));
  ok(ws.play.st === 'P--' && ws.play.busy && ws.play.countIn && ws.play.n === 1, 'play() = Count-in: the run starts: ' + J(ws.play));
  ok(ws.again.same && ws.again.n === 0, 'play() while it runs does not restart it');
  ok(ws.stop.st === '---' && !ws.stop.busy && ws.stop.view === 'session' && ws.stop.n === 1, 'stop(): the run ends, the session stays: ' + J(ws.stop));
  ok(ws.own.st === 'P--' && ws.own.n === 1, 'the page\'s own Count-in button: state() follows');
  ok(ws.jam === 'P--', 'another transport\'s claim leaves the run alone, as before');
  ok(ws.master.st === '---' && !ws.master.busy && ws.master.view === 'session' && ws.master.n === 1, 'the top bar\'s Stop ends it: ' + J(ws.master));
  ok(ws.report.view === 'report' && ws.report.st === '---' && ws.report.can === true && ws.report.n >= 1, 'a run that ends by itself: the report, "changed" was sent: ' + J(ws.report));
  ok(ws.guard === 'report' && ws.againRun.view === 'session' && ws.againRun.st === 'P--', 'on the report play() = Again (not in the instant it appears): ' + ws.guard + ' -> ' + J(ws.againRun));
  ok(ws.away.st === '---' && !ws.away.busy, 'away from the Woodshed play() starts nothing');

  console.log('# Woodshed: a guided performance (it can pause)');
  const pf = await page.evaluate(async () => {
    const o = {}, tp = () => __tp('shed'), st = () => { const s = PerformancePlayer.snapshot(); return s ? s.status : 'none'; };
    window.__t = 0;
    App.switchTo('shed'); await __sleep(150);
    let n = __n('shed');
    Woodshed.performanceStart({ title: 'Transport piece', bpm: 120, len: 4, notes: [48, 50, 52, 53].map((m, i) => ({ m, t: i, d: 1, v: 90 })) }, 'wait', { clock: () => window.__t });
    const c = document.getElementById('pf-countin'); c.value = '0'; c.dispatchEvent(new Event('change', { bubbles: true }));
    await __sleep(60);
    o.open = { st: __st('shed'), status: st(), can: __can('shed', 'canPlay'), canPause: __can('shed', 'canPause'), label: __label('shed'), view: Woodshed.view, n: __n('shed') - n };
    n = __n('shed');
    tp().play(); await __sleep(60);
    o.play = { st: __st('shed'), status: st(), start: __q('#pf-start').disabled, n: __n('shed') - n };
    n = __n('shed'); tp().play(); await __sleep(30);
    o.again = { status: st(), n: __n('shed') - n };
    n = __n('shed');
    tp().pause(); await __sleep(40);
    o.pause = { st: __st('shed'), status: st(), btn: __txt('#pf-pause'), n: __n('shed') - n };
    n = __n('shed');
    tp().play(); await __sleep(60);
    o.resume = { st: __st('shed'), status: st(), n: __n('shed') - n };
    n = __n('shed');
    tp().stop(); await __sleep(60);
    o.stop = { st: __st('shed'), status: st(), n: __n('shed') - n };
    // the player's own buttons
    n = __n('shed');
    __q('#pf-start').click(); await __sleep(60);
    o.own = { st: __st('shed'), n: __n('shed') - n };
    __q('#pf-pause').click(); await __sleep(40);
    o.ownPause = __st('shed');
    // paused, then the top bar's Stop: it ends
    n = __n('shed');
    __master(); await __sleep(60);
    o.masterPaused = { st: __st('shed'), status: st(), n: __n('shed') - n };
    // running, then the top bar's Stop
    tp().play(); await __sleep(60);
    o.run2 = st();
    __master(); await __sleep(60);
    o.master = { st: __st('shed'), status: st() };
    // back to the library: nothing to play again
    n = __n('shed');
    __q('#pf-back').click(); await __sleep(80);
    o.back = { view: Woodshed.view, can: __can('shed', 'canPlay'), canPause: __can('shed', 'canPause'), st: __st('shed'), n: __n('shed') - n };
    return o;
  });
  ok(pf.open.st === '---' && pf.open.status === 'idle' && pf.open.can === true && pf.open.canPause === true && pf.open.label === 'Transport piece' && pf.open.view === 'performance' && pf.open.n >= 1, 'a guided performance is open: can play, CAN pause, the label is the piece: ' + J(pf.open));
  ok(pf.play.st === 'P--' && pf.play.status === 'running' && pf.play.start === true && pf.play.n >= 1, 'play() = Start: ' + J(pf.play));
  ok(pf.again.status === 'running' && pf.again.n === 0, 'play() while it runs does not restart it');
  ok(pf.pause.st === '-H-' && pf.pause.status === 'paused' && pf.pause.btn === 'Resume' && pf.pause.n >= 1, 'pause() = Pause: its button says Resume: ' + J(pf.pause));
  ok(pf.resume.st === 'P--' && pf.resume.status === 'running' && pf.resume.n >= 1, 'play() = Resume: ' + J(pf.resume));
  ok(pf.stop.st === '---' && pf.stop.status === 'stopped' && pf.stop.n >= 1, 'stop() = Stop: ' + J(pf.stop));
  ok(pf.own.st === 'P--' && pf.own.n >= 1 && pf.ownPause === '-H-', 'the player\'s own Start and Pause: state() follows');
  ok(pf.masterPaused.st === '---' && pf.masterPaused.status === 'stopped' && pf.masterPaused.n >= 1, 'the top bar\'s Stop ends a paused performance: ' + J(pf.masterPaused));
  ok(pf.run2 === 'running' && pf.master.st === '---' && pf.master.status === 'stopped', 'and a running one: ' + J(pf.master));
  ok(pf.back.view === 'lib' && pf.back.can === false && pf.back.canPause === false && pf.back.st === '---' && pf.back.n >= 1, 'back in the library: nothing to play, "changed" was sent: ' + J(pf.back));

  // ------------------------------------------------------------------------------------------
  console.log('# MIDI page: the Player (there only while a file is open)');
  const mp = await page.evaluate(async () => {
    const o = {}, tp = () => __tp('midihub'), P = SLMidiHub.player;
    const ons = () => window.__sent.filter(b => (b[0] & 0xF0) === 0x90 && b[2] > 0).length, offs = () => window.__sent.filter(b => (b[0] & 0xF0) === 0x80 || ((b[0] & 0xF0) === 0x90 && b[2] === 0)).length;
    o.none = tp();
    let n = __n('midihub');
    P.loadScore({ title: 'Transport tune', bpm: 120, len: 16, notes: Array.from({ length: 16 }, (_, i) => ({ t: i, d: 0.9, m: 60 + (i % 5), v: 90 })) });
    await __sleep(30);
    o.loaded = { has: !!tp(), st: tp() ? __st('midihub') : '', label: tp() ? __label('midihub') : '', pause: tp() ? typeof tp().pause : '', n: __n('midihub') - n };
    // not on the MIDI page: the Player never plays hidden
    tp().play(); await __sleep(40);
    o.hidden = { st: __st('midihub'), playing: P.state.playing };
    P.show(); await __sleep(250);
    window.__sent.length = 0;
    n = __n('midihub');
    tp().play(); await __sleep(120);
    o.play = { st: __st('midihub'), btn: __txt('#mh-plplay'), ons: ons(), n: __n('midihub') - n };
    n = __n('midihub'); tp().play(); await __sleep(30);
    o.again = __n('midihub') - n;
    await __sleep(700);
    o.runs = ons() >= 2 && P.state.pos > 0.5;
    n = __n('midihub');
    tp().pause(); await __sleep(40);
    o.pause = { st: __st('midihub'), btn: __txt('#mh-plplay'), held: P.state.held, ons: ons(), offs: offs(), pos: P.state.pos, n: __n('midihub') - n };
    n = __n('midihub');
    tp().play(); await __sleep(80);
    o.resume = { st: __st('midihub'), pos: P.state.pos, n: __n('midihub') - n };
    n = __n('midihub');
    tp().stop(); await __sleep(40);
    o.stop = { st: __st('midihub'), btn: __txt('#mh-plplay'), pos: P.state.pos, held: P.state.held, n: __n('midihub') - n };
    // the Player's own button, then the top bar's Stop
    n = __n('midihub');
    __q('#mh-plplay').click(); await __sleep(80);
    o.own = { st: __st('midihub'), n: __n('midihub') - n };
    await __sleep(300);
    n = __n('midihub');
    __master(); await __sleep(40);
    o.master = { st: __st('midihub'), pos: P.state.pos, held: P.state.held, n: __n('midihub') - n };
    // paused, then the top bar's Stop: back to the start
    tp().play(); await __sleep(400); tp().pause(); await __sleep(30);
    o.held = __st('midihub');
    __master(); await __sleep(30);
    o.heldMaster = { st: __st('midihub'), pos: P.state.pos };
    // every note that went on was let go
    o.notes = { ons: ons(), offs: offs() };
    return o;
  });
  ok(mp.none === null, 'no file open: no transport');
  ok(mp.loaded.has && mp.loaded.st === '---' && mp.loaded.label === 'Transport tune' && mp.loaded.pause === 'function' && mp.loaded.n === 1, 'a file is open: there it is, with pause, named after the file, "changed" was sent: ' + J(mp.loaded));
  ok(mp.hidden.st === '---' && !mp.hidden.playing, 'away from the MIDI page play() starts nothing (the Player never plays hidden)');
  ok(mp.play.st === 'P--' && mp.play.btn === 'Pause' && mp.play.ons >= 1 && mp.play.n === 1, 'play() = the Player\'s Play: notes reach the synth, the button says Pause: ' + J(mp.play));
  ok(mp.again === 0 && mp.runs, 'play() while it plays changes nothing; it really runs');
  ok(mp.pause.st === '-H-' && mp.pause.btn === 'Play' && mp.pause.held === 0 && mp.pause.ons === mp.pause.offs && mp.pause.pos > 0 && mp.pause.n === 1, 'pause(): paused where it was, every note let go: ' + J(mp.pause));
  ok(mp.resume.st === 'P--' && mp.resume.pos >= mp.pause.pos && mp.resume.n === 1, 'play() goes on from there: ' + J(mp.resume));
  ok(mp.stop.st === '---' && mp.stop.btn === 'Play' && mp.stop.pos === 0 && mp.stop.held === 0 && mp.stop.n === 1, 'stop(): back to the start, ONE "changed": ' + J(mp.stop));
  ok(mp.own.st === 'P--' && mp.own.n === 1, 'the Player\'s own Play button: state() follows');
  ok(mp.master.st === '---' && mp.master.pos === 0 && mp.master.held === 0 && mp.master.n === 1, 'the top bar\'s Stop stops it: ' + J(mp.master));
  ok(mp.held === '-H-' && mp.heldMaster.st === '---' && mp.heldMaster.pos === 0, 'a paused file goes back to its start on the top bar\'s Stop');
  ok(mp.notes.ons > 0 && mp.notes.ons === mp.notes.offs, 'every note that went on was let go (' + mp.notes.ons + ' on, ' + mp.notes.offs + ' off)');

  // ------------------------------------------------------------------------------------------
  console.log('# Beat Pad: Play, Stop, Record');
  const bp = await page.evaluate(async () => {
    const o = {}, tp = () => __tp('beatpad'), E = SLBeatEngine, frame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    App.switchTo('beatpad'); await __until(() => App.active === 'beatpad', 3000);
    await E.show(); await __sleep(200);
    o.before = { st: __st('beatpad'), label: __label('beatpad'), rec: __can('beatpad', 'canRecord'), pause: typeof tp().pause, play: __q('#bp-play').getAttribute('aria-pressed') };
    let n = __n('beatpad');
    tp().play(); await __sleep(150); await frame();
    o.play = { st: __st('beatpad'), running: E.state().running, btn: __q('#bp-play').getAttribute('aria-pressed'), n: __n('beatpad') - n };
    n = __n('beatpad'); tp().play(); await __sleep(30);
    o.again = { running: E.state().running, n: __n('beatpad') - n };
    const b0 = E.state().beat; await __sleep(400);
    o.runs = E.state().beat > b0;
    n = __n('beatpad');
    tp().record(); await __sleep(60); await frame();
    o.rec = { st: __st('beatpad'), recording: E.state().recording, btn: __q('#bp-rec').getAttribute('aria-pressed'), n: __n('beatpad') - n };
    n = __n('beatpad');
    tp().record(); await __sleep(60);
    o.recOff = { st: __st('beatpad'), n: __n('beatpad') - n };
    n = __n('beatpad');
    tp().stop(); await __sleep(60); await frame();
    o.stop = { st: __st('beatpad'), running: E.state().running, btn: __q('#bp-play').getAttribute('aria-pressed'), n: __n('beatpad') - n };
    // Record from a standstill = count-in, then record
    n = __n('beatpad');
    tp().record(); await __sleep(120);
    o.recCold = { st: __st('beatpad'), counting: E.state().counting, n: __n('beatpad') - n };
    // the top bar's Stop
    n = __n('beatpad');
    __master(); await __sleep(60);
    o.master = { st: __st('beatpad'), running: E.state().running, n: __n('beatpad') - n };
    // the page's own buttons
    n = __n('beatpad');
    __q('#bp-play').click(); await __sleep(80);
    o.own = { st: __st('beatpad'), n: __n('beatpad') - n };
    __q('#bp-play').click(); await __sleep(60);
    o.ownStop = __st('beatpad');
    // away from the tab: nothing starts
    App.switchTo('songs'); await __sleep(200);
    tp().play(); tp().record(); await __sleep(80);
    o.away = { st: __st('beatpad'), rec: __can('beatpad', 'canRecord'), running: E.state().running };
    return o;
  });
  ok(bp.before.st === '---' && bp.before.label === 'Beat loop' && bp.before.rec === true && bp.before.pause === 'undefined', 'Beat Pad: idle, it can record, no pause: ' + J(bp.before));
  ok(bp.play.st === 'P--' && bp.play.running && bp.play.btn === 'true' && bp.play.n === 1, 'play() = the Play button: the beat runs, the button is lit: ' + J(bp.play));
  ok(bp.again.running && bp.again.n === 0 && bp.runs, 'play() while it runs does not stop it; the beat really moves on');
  ok(bp.rec.st === 'P-R' && bp.rec.recording && bp.rec.btn === 'true' && bp.rec.n === 1, 'record() = the Record button: ' + J(bp.rec));
  ok(bp.recOff.st === 'P--' && bp.recOff.n === 1, 'record() again = recording off, the beat goes on');
  ok(bp.stop.st === '---' && !bp.stop.running && bp.stop.btn === 'false' && bp.stop.n === 1, 'stop(): ' + J(bp.stop));
  ok(bp.recCold.st === 'P-R' && bp.recCold.counting && bp.recCold.n === 1, 'record() from a standstill = count-in, then record: ' + J(bp.recCold));
  ok(bp.master.st === '---' && !bp.master.running && bp.master.n === 1, 'the top bar\'s Stop stops the beat and the take: ' + J(bp.master));
  ok(bp.own.st === 'P--' && bp.own.n === 1 && bp.ownStop === '---', 'the page\'s own Play button: state() follows');
  ok(bp.away.st === '---' && bp.away.rec === false && !bp.away.running, 'away from the Beat Pad nothing starts: ' + J(bp.away));

  ok(errs.length === 0, 'no page errors (Woodshed, MIDI Player, Beat Pad): ' + errs.join(' | '));
  await ctx.close();
  await browser.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall transport-pages checks passed');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error('Error', e); process.exit(1); });
