// soundLAB's CLOCK (3.0, js/clock.js): ONE tempo for the gear, against stand-in ports like
// the owner's set-up of 2026-12-31 (tests/rig.test.js): a LUMI on USB, a MIDI box with plain
// port names, a MODX8+ behind the box (it hears "MIDIOUT3 (U6MIDI Pro)", it answers on
// "MIDIIN2 (U6MIDI Pro)"), the MODX's unused USB port "MODX-1", Windows' Wavetable synth and
// (in most blocks) a Helix on its own USB MIDI port.
// Checks: 24 ticks for every beat at 120 and after a tempo change, on a steady grid (the
// engine's own time is simulated: step(t)), no burst after a stall; Start / Stop / Continue
// on 'transport:master' and on the click alone, to the synth only; the click's beat carries
// tick 0 (real time, the real metronome); nothing while switched off, nothing to a LUMI, to
// a port that never answered or from a window that does not drive the gear, nothing before
// MIDI is connected; the MIDI page's Clock out button is the same switch; the Helix gets
// ticks on its own port without the Arm gate and nothing else, or taps through the gate
// where there is only the one shared output (the phone app's bridge); the My gear rows, the
// hints, the "keeps its own tempo" line; and THE SYNTH'S CLOCK STEPS BACK: another
// device's clock on a plain input puts it on hold (found while sending, or there already
// when the switch goes on), My gear says whose clock it is, and soundLAB's takes over by
// itself three seconds after that clock stops.
const { chromium } = require('playwright');
const env = require('./env');
let fails = 0, checks = 0;
function ok(c, msg) { checks++; if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }
const J = JSON.stringify;

// the stand-in gear, in every page of a context
function gear({ seed, wanted, helix, modx }) {
  window.__rawIdentity = true;   // tests/env.js: this suite's own ports do the talking
  window.__rawClock = true;      // ... and they get every tick, with its time
  if (!sessionStorage.getItem('ck.seeded')) {
    sessionStorage.setItem('ck.seeded', '1');
    if (!localStorage.getItem('guitarlab.help.seen')) {
      ['help.seen', 'help.done', 'qz.landed'].forEach(k => localStorage.setItem('guitarlab.' + k, 'true'));
      if (wanted !== false) localStorage.setItem('guitarlab.midi.wanted', 'true');
      localStorage.setItem('guitarlab.met.bpm', '120');
      for (const k in seed) localStorage.setItem('guitarlab.' + k, JSON.stringify(seed[k]));
    }
  }
  window.__by = {}; window.__modxOn = modx !== false; window.__T = 0;
  const inp = (id, name) => ({ id, name, state: 'connected', onmidimessage: null, addEventListener() {}, removeEventListener() {} });
  const I = { i1: inp('i1', 'U6MIDI Pro'), i2: inp('i2', 'MIDIIN2 (U6MIDI Pro)'), i3: inp('i3', 'MIDIIN3 (U6MIDI Pro)'), im: inp('im', 'MODX-1'), il: inp('il', 'ROLI LUMI Keys BLOCK') };
  if (helix) I.ih = inp('ih', 'Helix Stadium XL');
  const feed = (port, b, ms) => setTimeout(() => { if (port.onmidimessage) port.onmidimessage({ data: new Uint8Array(b) }); }, ms || 1);
  // the MODX8+ behind OUT 3 says who it is on IN 2 (only while it is switched on)
  const modxDev = (a) => { if (window.__modxOn && a.length === 6 && a[0] === 0xF0 && a[1] === 0x7E && a[2] === 0x00 && a[3] === 0x06 && a[4] === 0x01) feed(I.i2, [0xF0, 0x7E, 0x00, 0x06, 0x02, 0x43, 0x00, 0x41, 0x6A, 0x06, 0x00, 0x00, 0x00, 0x7F, 0xF7], 3); };
  const out = (id, name, dev) => ({ id, name, state: 'connected', send: function (b, at) { const a = Array.from(b); (window.__by[id] = window.__by[id] || []).push({ b: a, at: at }); if (dev) dev(a); } });
  const O = [out('o1', 'U6MIDI Pro'), out('o2', 'MIDIOUT2 (U6MIDI Pro)'), out('o3', 'MIDIOUT3 (U6MIDI Pro)', modxDev), out('om', 'MODX-1'),
    out('ol', 'ROLI LUMI Keys BLOCK'), out('gs', 'Microsoft GS Wavetable Synth')];
  if (helix) O.push(out('hx', 'Helix Stadium XL'));
  const access = window.__access = { inputs: new Map(Object.keys(I).map(k => [k, I[k]])), outputs: new Map(O.map(o => [o.id, o])), sysexEnabled: true, onstatechange: null };
  navigator.requestMIDIAccess = () => Promise.resolve(access);
  window.__in = (id, bytes) => { const p = access.inputs.get(id); if (p && p.onmidimessage) p.onmidimessage({ data: new Uint8Array(bytes) }); };
  window.__wait = (ms) => new Promise(r => setTimeout(r, ms));
  window.__clear = () => { Object.keys(window.__by).forEach(k => { window.__by[k].length = 0; }); };
  // the clock bytes a port got: 'F8' times, or every realtime byte as [byte, at]
  window.__f8 = (id) => (window.__by[id] || []).filter(x => x.b.length === 1 && x.b[0] === 0xF8).map(x => x.at);
  window.__rt = (id) => (window.__by[id] || []).filter(x => x.b.length === 1 && x.b[0] >= 0xF8).map(x => [x.b[0], x.at]);
  window.__tr = (id) => (window.__by[id] || []).filter(x => x.b.length === 1 && x.b[0] > 0xF8).map(x => x.b[0]);
  window.__other = (id) => (window.__by[id] || []).filter(x => !(x.b.length === 1 && x.b[0] >= 0xF8) && !(x.b[0] === 0xF0)).map(x => x.b.join(' '));
  // the clock's own time, in the suite's hands
  window.__sim = (t0) => { window.__T = t0; App.clock.test({ now: () => window.__T }); App.clock.refresh(); };
  window.__run = (ms, by) => { const end = window.__T + ms; let n = 0; while (window.__T < end) { window.__T += by || 15; n += App.clock.step(window.__T); } return n; };
  window.__gaps = (a) => a.slice(1).map((t, i) => t - a[i]);
  window.__q = (s) => document.querySelector(s);
  window.__tempo = (bpm) => { App.store.set('met.bpm', bpm); App.emit('tempo', { bpm: bpm, source: 'test' }); };
  window.__rows = () => [...document.querySelectorAll('#panel-rig .rig-trow')].map(r => ({ name: r.querySelector('b').textContent, say: r.querySelector('.rig-what span').textContent, sw: r.querySelector('.rig-sw') ? r.querySelector('.rig-sw').getAttribute('aria-checked') : null }));
}

async function open(browser, opts) {
  opts = opts || {};
  const ctx = opts.ctx || await browser.newContext({ viewport: { width: 1280, height: 900 } });
  if (!opts.ctx) await ctx.addInitScript(gear, { seed: opts.seed || {}, wanted: opts.wanted, helix: opts.helix !== false, modx: opts.modx });
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(opts.url || env.URL);
  await page.waitForFunction(() => window.App && App.rig && App.clock && App.midi && App.active);
  if (opts.wanted !== false) {
    await page.waitForFunction(() => App.midi.ready);
    await page.evaluate(() => App.rig.settled());
    await page.waitForFunction(() => App.rig.owner !== null);
  }
  return { ctx, page, errs };
}

(async () => {
  const browser = await chromium.launch({ executablePath: env.CHROMIUM, args: ['--autoplay-policy=no-user-gesture-required'] });
  let r;

  console.log('# 24 ticks for every beat, by itself, to the synth and the Helix only');
  const a = await open(browser, {});
  const page = a.page;
  // (the Helix's port is known by its name at once, the synth a moment later: when it has answered)
  await page.waitForFunction(() => App.clock.on && __f8('o3').length > 0 && __f8('hx').length > 0, null, { timeout: 8000 }).catch(() => {});
  r = await page.evaluate(async () => {
    const real = { o3: __f8('o3').length, hx: __f8('hx').length, t: App.clock.targets(), st: App.clock.status() };
    __clear(); __sim(10000);
    __run(2000);
    const o3 = __f8('o3'), hx = __f8('hx'), g = __gaps(o3);
    return { real, n: o3.filter(t => t > 10000 && t <= 12000).length, hxSame: J(o3) === J(hx), min: Math.min(...g), max: Math.max(...g),
      ol: (__by.ol || []).filter(x => x.b[0] >= 0xF8).length, gs: (__by.gs || []).length, o1: (__by.o1 || []).length, o2: (__by.o2 || []).length, om: (__by.om || []).length,
      tr: __tr('o3').concat(__tr('hx')), timed: o3.every(t => t > 0), ahead: Math.max(...o3) - __T };
    function J(x) { return JSON.stringify(x); }
  });
  ok(J(r.real.t.map(t => t.kind + ':' + t.name)) === J(['synth:MIDIOUT3 (U6MIDI Pro)', 'helix:Helix Stadium XL']), 'the targets are the synth that answered and the Helix’s own port: ' + J(r.real.t));
  ok(r.real.o3 > 0 && r.real.hx > 0 && r.real.st.on && r.real.st.owner, 'the clock runs by itself once the gear is found (both switches start on)');
  ok(r.n === 96, 'two seconds at 120 = 96 ticks to the synth: ' + r.n);
  ok(Math.abs(r.min - 60000 / 120 / 24) < 0.001 && Math.abs(r.max - 60000 / 120 / 24) < 0.001, 'every tick 20.833 ms after the last: ' + r.min.toFixed(4) + ' to ' + r.max.toFixed(4));
  ok(r.hxSame, 'the Helix gets the same ticks at the same times');
  ok(r.timed && r.ahead > 30 && r.ahead <= 61, 'each tick is handed on ahead with its own time (' + r.ahead.toFixed(1) + ' ms of them wait in the port)');
  ok(r.ol === 0 && r.gs === 0 && r.o1 === 0 && r.o2 === 0 && r.om === 0, 'nothing to the LUMI, the Wavetable synth, the other box ports or the unused MODX USB port: ' + J([r.ol, r.gs, r.o1, r.o2, r.om]));
  ok(r.tr.length === 0, 'no Start or Stop while nothing plays: ' + J(r.tr));

  console.log('# a tempo change: the next tick moves, no burst, no gap; a stall never ends in a burst');
  r = await page.evaluate(async () => {
    __clear(); const t0 = __T;
    __run(300); __tempo(90); __run(2000);
    const o3 = __f8('o3'), g = __gaps(o3), p120 = 60000 / 120 / 24, p90 = 60000 / 90 / 24;
    const odd = g.filter(x => Math.abs(x - p120) > 0.001 && Math.abs(x - p90) > 0.001);
    const firstSlow = g.findIndex(x => Math.abs(x - p90) < 0.001), late = o3.filter(t => t > __T - 1000 && t <= __T).length;
    // the page hangs for half a second: no tick is lost inside the beat, none comes in a burst
    const before = o3[o3.length - 1];
    __clear(); __T += 500; const tStall = __T; const n = App.clock.step(__T); const early = __f8('o3').filter(t => t < tStall).length;
    __run(1000);
    const s3 = __f8('o3'), g2 = __gaps(s3), tail = g2.slice(-12);
    const made = g2.filter(x => x < p90 - 0.001), count = s3.length, should = (s3[s3.length - 1] - before) / p90;
    // ... and for seven and a half beats (a sleeping computer): the whole beats are left out, the rest is made up
    const before2 = s3[s3.length - 1];
    __clear(); __T += 5000; const tLong = __T; const n2 = App.clock.step(__T); __run(1500);
    const s4 = __f8('o3'), g4 = __gaps(s4), should2 = (s4[s4.length - 1] - before2) / p90, left = should2 - s4.length;
    __tempo(120); __run(200);
    return { odd, firstSlow, slowAfter: g.slice(firstSlow).every(x => Math.abs(x - p90) < 0.001), late, n, early, min2: Math.min(...g2), tailMin: Math.min(...tail), tailMax: Math.max(...tail), p90,
      made: made.length, count, should, n2, left, min4: Math.min(...g4), early2: s4.filter(t => t < tLong).length, tail4: g4.slice(-12).every(x => Math.abs(x - p90) < 0.001),
      lead: (o3[firstSlow] - t0 - 300) };
  });
  ok(r.odd.length === 0 && r.firstSlow > 0 && r.slowAfter, 'the ticks go from 20.833 ms apart to 27.778 ms apart with nothing in between: ' + J(r.odd));
  ok(r.late === 36, 'a second at 90 = 36 ticks: ' + r.late);
  ok(r.lead < 100, 'the new tempo is on the cable within a tenth of a second (' + r.lead.toFixed(0) + ' ms: the ticks already handed on play out)');
  ok(r.n <= 6 && r.early === 0 && r.min2 > r.p90 / 2 - 0.001, 'after a half-second stall no burst: ' + r.n + ' ticks in the first look, none dated back, never closer than half a step (' + r.min2.toFixed(2) + ' ms)');
  ok(r.made >= 12 && Math.abs(r.count - r.should) < 0.001, 'the ' + r.made + ' ticks it missed are made up at twice the pace at most: ' + r.count + ' ticks sent where ' + r.should.toFixed(3) + ' belong (a device that counts them is still on the beat)');
  ok(Math.abs(r.tailMin - r.p90) < 0.001 && Math.abs(r.tailMax - r.p90) < 0.001, 'then it keeps its even step again');
  ok(Math.abs(r.left - Math.round(r.left)) < 0.001 && Math.round(r.left) > 0 && Math.round(r.left) % 24 === 0 && r.early2 === 0 && r.min4 > r.p90 / 2 - 0.001 && r.tail4,
    'after five seconds of nothing the whole beats are left out (' + Math.round(r.left) + ' ticks = ' + (Math.round(r.left) / 24) + ' beats), the rest is made up, no burst (' + r.n2 + ' in the first look)');

  console.log('# Start, Stop and Continue follow the top bar’s transport; the synth only');
  r = await page.evaluate(async () => {
    const o = {};
    __clear();
    App.emit('transport:master', { playing: true, recording: false, owner: 'jam', action: 'play' });
    __run(100);
    const rt = __rt('o3'), i = rt.findIndex(x => x[0] === 0xFA);
    o.start = __tr('o3'); o.startGap = i >= 0 && rt[i + 1] ? rt[i + 1][1] - rt[i][1] : null; o.next = i >= 0 && rt[i + 1] ? rt[i + 1][0] : null;
    o.wait = i >= 0 ? rt[i][1] - (__T - 100) : null;
    App.emit('transport:master', { playing: true, recording: false, owner: 'jam', action: 'play' });   // said again: nothing new
    __run(100); o.again = __tr('o3');
    App.emit('transport:master', { playing: false, recording: false, owner: 'jam', action: 'pause' });
    o.pause = __tr('o3'); __run(100);
    App.emit('transport:master', { playing: true, recording: false, owner: 'jam', action: 'play' });
    __run(100); o.cont = __tr('o3');
    App.emit('transport:master', { playing: false, recording: false, owner: 'jam', action: 'stop' });
    o.stop = __tr('o3'); __run(60);
    App.emit('transport:master', { playing: false, recording: true, owner: 'pad', action: 'record' });
    __run(100); o.rec = __tr('o3');
    App.emit('transport:master', { playing: false, recording: false, owner: 'pad', action: 'stop' });
    o.end = __tr('o3');
    // paused, then stopped: the next play starts from the top
    App.emit('transport:master', { playing: true, action: 'play' }); __run(60);
    App.emit('transport:master', { playing: false, action: 'pause' }); __run(60);
    App.emit('transport:master', { playing: false, action: 'stop' }); __run(60);
    __clear();
    App.emit('transport:master', { playing: true, action: 'play' }); __run(60);
    App.emit('transport:master', { playing: false, action: 'stop' });
    o.top = __tr('o3');
    o.hx = __tr('hx'); o.ticksOn = __f8('o3').length > 0;
    return o;
  });
  ok(J(r.start) === J([0xFA]) && r.next === 0xF8 && r.startGap >= 0 && r.startGap <= 1.001, 'Play = one Start, right before a tick (' + r.startGap + ' ms)');
  ok(r.wait < 90, 'the Start is on its way within the look-ahead (' + (r.wait == null ? '-' : r.wait.toFixed(0)) + ' ms)');
  ok(J(r.again) === J([0xFA]), 'the same state said again sends nothing more');
  ok(J(r.pause) === J([0xFA, 0xFC]) && J(r.cont) === J([0xFA, 0xFC, 0xFB]), 'Pause = Stop, Play after a pause = Continue: ' + J(r.cont));
  ok(J(r.stop) === J([0xFA, 0xFC, 0xFB, 0xFC]), 'Stop = Stop');
  ok(J(r.rec) === J([0xFA, 0xFC, 0xFB, 0xFC, 0xFA]) && r.end[r.end.length - 1] === 0xFC, 'Record starts the gear too, its end stops it: ' + J(r.end));
  ok(J(r.top) === J([0xFA, 0xFC]), 'paused and then stopped: the next Play is a Start, not a Continue: ' + J(r.top));
  ok(r.hx.length === 0 && r.ticksOn, 'the Helix gets ticks only: never a Start or a Stop');

  console.log('# the click alone counts while nothing else plays');
  r = await page.evaluate(async () => {
    const o = {};
    __clear();
    App.emit('met:state', { running: true }); __run(100); o.on = __tr('o3');
    App.emit('transport:master', { playing: true, action: 'play' }); __run(60); o.both = __tr('o3');
    App.emit('met:state', { running: false }); __run(60); o.clickOff = __tr('o3');
    App.emit('transport:master', { playing: false, action: 'stop' }); o.off = __tr('o3');
    return o;
  });
  ok(J(r.on) === J([0xFA]), 'the click starts the gear');
  ok(J(r.both) === J([0xFA]) && J(r.clickOff) === J([0xFA]), 'something else joining, or the click stopping under it, sends nothing');
  ok(J(r.off) === J([0xFA, 0xFC]), 'the last thing to stop sends the Stop');

  console.log('# the click’s beat carries tick 0 (real time, the real metronome)');
  r = await page.evaluate(async () => {
    App.clock.test({ now: null });
    await __wait(150); __clear();
    App.metronome.start();
    await __wait(1900);
    const rt = __rt('o3'), i = rt.findIndex(x => x[0] === 0xFA), ctx = App.getAudio(), ts = ctx.getOutputTimestamp();
    const perf = (audio) => ts.performanceTime + (audio - ts.contextTime) * 1000;       // when that audio time leaves the speakers
    const beatOf = (t) => perf(App.metronome.nearestBeat(ts.contextTime + (t - ts.performanceTime) / 1000));
    const zero = i >= 0 ? rt[i + 1][1] : null, err0 = zero == null ? null : zero - beatOf(zero);
    // every 24th tick after it sits on a beat too
    const ticks = rt.slice(i + 1).filter(x => x[0] === 0xF8).map(x => x[1]), errs = [];
    for (let k = 24; k < ticks.length; k += 24) errs.push(ticks[k] - beatOf(ticks[k]));
    const g = __gaps(ticks), p = 60000 / 120 / 24;
    App.metronome.stop();
    await __wait(60);
    const tr = __tr('o3');
    __sim(50000);
    return { i, err0, errs, worst: Math.max(...g.map(x => Math.abs(x - p))), n: ticks.length, tr, running: App.metronome.running() };
  });
  ok(r.i >= 0 && r.err0 != null && Math.abs(r.err0) < 8, 'the Start’s first tick falls on a beat of the click (' + (r.err0 == null ? 'no Start' : r.err0.toFixed(2) + ' ms off') + ')');
  ok(r.errs.length >= 2 && r.errs.every(e => Math.abs(e) < 8), 'and so does every 24th tick after it: ' + J(r.errs.map(e => +e.toFixed(2))));
  ok(r.worst < 20.833 * 0.26, 'pulling onto the click never moves a tick by more than a quarter step (' + r.worst.toFixed(2) + ' ms)');
  ok(r.tr[0] === 0xFA && r.tr[r.tr.length - 1] === 0xFC && r.tr.length === 2, 'the click’s own start and stop: ' + J(r.tr));

  console.log('# switched off = nothing; the switch is kept');
  r = await page.evaluate(async () => {
    const o = {};
    App.emit('transport:master', { playing: true, action: 'play' }); __run(100);
    __clear();
    App.clock.set('synth', false);
    o.bye = __tr('o3'); __clear(); __run(500);
    o.o3 = __rt('o3').length; o.hx = __f8('hx').length; o.store = App.store.get('rig.clock'); o.sending = [App.clock.sending('synth'), App.clock.sending('helix')];
    App.clock.set('helix', false); __clear(); __run(500);
    o.none = __rt('o3').length + __rt('hx').length; o.on = App.clock.on; o.rows = App.clock.status().rows.map(x => x.kind + ':' + x.on + ':' + x.say);
    App.clock.set('synth', true); App.clock.set('helix', true); __clear(); __run(500);
    o.back = [__f8('o3').length, __f8('hx').length]; o.noStart = __tr('o3');
    App.emit('transport:master', { playing: false, action: 'stop' });
    return o;
  });
  ok(J(r.bye) === J([0xFC]), 'a synth that was started is told to stop when its switch goes off');
  ok(r.o3 === 0 && r.hx > 20 && J(r.sending) === J([false, true]), 'synth switched off: not one byte more to it, the Helix goes on');
  ok(J(r.store) === J({ synth: false, helix: true }), 'the switch is stored: ' + J(r.store));
  ok(r.none === 0 && r.on === false && J(r.rows) === J(['synth:false:Off', 'helix:false:Off']), 'both off: the clock stops, the rows say Off: ' + J(r.rows));
  ok(r.back[0] > 20 && r.back[1] > 20 && r.noStart.length === 0, 'both on again: ticks again (no Start in the middle of what plays)');

  console.log('# never a LUMI, never the key lights’ port, never a port that did not answer');
  r = await page.evaluate(async () => {
    const o = {}, api = SLMidiHub.api;
    api.pickOut('ol'); await __wait(30); __clear(); __run(300);
    o.lumi = { info: api.outInfo().name, ol: (__by.ol || []).filter(x => x.b[0] >= 0xF8).length, o3: __f8('o3').length, why: App.clock.why('synth'), t: App.clock.targets().map(t => t.kind) };
    o.direct = App.midi.sendClock('ol', [0xF8], 1);
    api.pickOut('shared'); await __wait(30); __clear(); __run(300);
    o.shared = { all: Object.keys(__by).filter(k => k !== 'hx' && __rt(k).length), why: App.clock.why('synth') };
    api.pickOut('o2'); await __wait(30); __clear(); __run(300);        // picked by hand = trusted
    o.hand = { o2: __f8('o2').length, o3: __f8('o3').length };
    api.pickOut('om'); await __wait(30); __clear(); __run(300);        // the MODX's other cable, which is dead: the MODX answers on OUT 3
    o.dead = { om: __f8('om').length, o3: __f8('o3').length, moved: api.outInfo().moved || '' };
    api.pickOut('auto'); await __wait(30); __clear(); __run(300);
    o.auto = { o3: __f8('o3').length, om: __f8('om').length };
    o.notClock = [App.midi.sendClock('o3', [0x90, 60, 100], 1), App.midi.sendClock('o3', [0xFE], 1), App.midi.sendClock('o3', [0xF8, 0xF8], 1), App.midi.sendClock('nope', [0xF8], 1)];
    return o;
  });
  ok(r.lumi.ol === 0 && r.lumi.o3 === 0 && J(r.lumi.t) === J(['helix']) && /LUMI/.test(r.lumi.why), 'the LUMI picked as the synth’s port: no clock at all to it: ' + J(r.lumi));
  ok(r.direct === false, 'and the MIDI service refuses a clock byte for a LUMI');
  ok(r.shared.all.length === 0 && /key lights|LUMI/.test(r.shared.why), '"same as key lights" (the LUMI here): no clock there: ' + r.shared.why);
  ok(r.hand.o2 > 10 && r.hand.o3 === 0, 'a port picked by hand gets it (and the old one stops)');
  ok(r.dead.o3 > 10 && r.dead.om === 0 && r.dead.moved === 'MODX-1', 'a dead port of the same MODX picked by hand: the clock goes where the MODX answers: ' + J(r.dead));
  ok(r.auto.o3 > 10 && r.auto.om === 0, 'back on "find it for me": the synth that answers');
  ok(J(r.notClock) === J([false, false, false, false]), 'sendClock sends timing bytes only, to a port that is there');

  console.log('# the MIDI page’s Clock out button is the same switch');
  r = await page.evaluate(async () => {
    const o = {};
    App.switchTo('midihub'); await __wait(80);
    SLMidiHub.api.view('controls'); await __wait(30);
    const b = __q('#mh-clock');
    o.t0 = b.textContent; o.act0 = b.classList.contains('active');
    __clear(); b.click(); await __wait(20); __run(300);
    o.t1 = b.textContent; o.sw1 = App.clock.want('synth'); o.o3 = __rt('o3').length; o.busy1 = SLMidiHub.api.busy();
    b.click(); await __wait(20); __clear(); __run(300);
    o.t2 = b.textContent; o.sw2 = App.clock.want('synth'); o.o3b = __f8('o3').length; o.busy2 = SLMidiHub.api.busy();
    __tempo(100); await __wait(20); o.t3 = b.textContent; __tempo(120); await __wait(20);
    // Start / Stop beside it: one byte by hand, as before
    __clear(); __q('#mh-start').click(); __q('#mh-stop').click();
    o.hand = (__by.o3 || []).filter(x => x.b.length === 1 && x.b[0] > 0xF8).map(x => [x.b[0], x.at === undefined]);
    return o;
  });
  ok(/^Clock out: on · 120 BPM$/.test(r.t0) && r.act0, 'it shows the clock running: ' + r.t0);
  ok(r.t1 === 'Clock out: off' && r.sw1 === false && r.o3 === 0 && r.busy1 === '', 'a press switches the synth’s clock off everywhere: ' + r.t1);
  ok(/^Clock out: on · 120 BPM$/.test(r.t2) && r.sw2 === true && r.o3b > 10 && r.busy2 === 'clock', 'another press switches it on again');
  ok(/100 BPM/.test(r.t3), 'the button follows the tempo: ' + r.t3);
  ok(J(r.hand) === J([[0xFA, true], [0xFC, true]]), 'Start and Stop there still send their one byte: ' + J(r.hand));

  console.log('# the Monitor and the Scope see the clock’s own bytes');
  r = await page.evaluate(async () => {
    const o = {};
    SLMidiHub.api.view('monitor'); await __wait(30);
    const rows = () => [...document.querySelectorAll('#mh-mon .mh-r')].map(x => x.textContent);
    const box = __q('#mh-monclock');
    box.checked = false; __q('#mh-monclear') && __q('#mh-monclear').click();
    const n0 = rows().length;
    __run(200); App.emit('transport:master', { playing: true, action: 'play' }); __run(100); App.emit('transport:master', { playing: false, action: 'stop' });
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    o.quiet = rows().slice(n0).filter(x => /OUT/.test(x)).map(x => x.replace(/^[\d.]+/, ''));
    box.checked = true; const n1 = rows().length; __run(200);
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    o.loud = rows().slice(n1).filter(x => /Clock/i.test(x)).length; box.checked = false;
    return o;
  });
  ok(r.quiet.length === 2 && /Start/i.test(r.quiet[0]) && /Stop/i.test(r.quiet[1]), 'the Monitor lists the clock’s Start and Stop, not its ticks: ' + J(r.quiet));
  ok(r.loud >= 8, 'with its Clock box ticked it lists the ticks too (' + r.loud + ')');

  console.log('# Thru never passes a second clock on while soundLAB’s own goes out');
  r = await page.evaluate(async () => {
    const o = {};
    App.store.set('midihub.thru', true); await __wait(20);
    __clear();
    [0xF8, 0xFA, 0xFB, 0xFC].forEach(b => __in('i3', [b]));
    __in('i3', [0x90, 64, 90]); __in('i3', [0x80, 64, 0]);
    await __wait(30);
    o.on = (__by.o3 || []).filter(x => x.at === undefined).map(x => x.b.join(' '));
    App.clock.set('synth', false); __clear();
    [0xF8, 0xFA, 0xFC].forEach(b => __in('i3', [b]));
    await __wait(30);
    o.off = (__by.o3 || []).map(x => x.b.join(' '));
    App.clock.set('synth', true); App.store.set('midihub.thru', false);
    return o;
  });
  ok(J(r.on) === J(['144 64 90', '128 64 0']), 'Thru passes the notes on, not another device’s clock, start or stop: ' + J(r.on));
  ok(J(r.off) === J(['248', '250', '252']), 'with soundLAB’s clock switched off Thru passes them as before: ' + J(r.off));

  console.log('# the Helix: ticks on its own port without the Arm gate, and nothing else');
  r = await page.evaluate(async () => {
    const o = {};
    o.mode = SLHelix.clock.mode(); o.armed = SLHelix.armed; o.name = SLHelix.clock.name();
    __clear(); __run(400);
    o.f8 = __f8('hx').length; o.other = (__by.hx || []).filter(x => !(x.b.length === 1 && x.b[0] === 0xF8)).map(x => x.b.join(' '));
    o.refuse = [SLHelix.clock.send([0xFA], 1), SLHelix.clock.send([0xB0, 64, 127], 1), SLHelix.clock.send([0xF8, 0xF8], 1)];
    o.taps = SLHelix.clock.taps(120);
    // the Helix page's "follow tempo changes" box is the same switch
    App.switchTo('helix'); await __wait(120);
    const box = __q('#hx-follow input');
    o.box0 = box.checked; box.checked = false; box.dispatchEvent(new Event('change', { bubbles: true })); await __wait(20);
    o.sw = App.clock.want('helix'); __clear(); __run(300); o.offN = __rt('hx').length;
    App.clock.set('helix', true); await __wait(20); o.box1 = box.checked;
    __clear(); __tempo(100); await __wait(900); __tempo(120);
    o.noTaps = (__by.hx || []).filter(x => x.b.length === 3).length;
    o.pageArmed = SLHelix.armed;
    return o;
  });
  ok(r.mode === 'midi' && r.name === 'Helix Stadium XL' && r.armed === false, 'its own MIDI port is found without opening the Helix page, output disarmed');
  ok(r.f8 >= 18 && r.other.length === 0, 'ticks reach it while disarmed (the tempo switch is its own yes), nothing but ticks: ' + r.f8 + ' ' + J(r.other));
  ok(J(r.refuse) === J([false, false, false]) && r.taps === false, 'its clock door lets a single tick through and nothing else; no taps while it has a port');
  ok(r.box0 === true && r.sw === false && r.offN === 0 && r.box1 === true, 'the Helix page’s "follow tempo changes" box is the My gear switch');
  ok(r.noTaps === 0 && r.pageArmed === false, 'a tempo change sends it no taps and never arms it');

  console.log('# My gear: one switch per device that is there');
  r = await page.evaluate(async () => {
    const o = {};
    App.switchTo('rig'); await __wait(450);
    o.lab = (__q('#panel-rig .rig-tempo .rig-lab') || {}).textContent;
    o.rows = __rows();
    o.hints = [...document.querySelectorAll('#panel-rig .rig-tempo .rig-hint')].map(x => x.textContent);
    o.clash = !!__q('#panel-rig .rig-clash');
    const sw = __q('[data-rigclock="synth"]'), box = sw.getBoundingClientRect();
    o.role = sw.getAttribute('role'); o.aria = sw.getAttribute('aria-label');
    o.tap = [Math.round(box.width) + 8, Math.round(box.height) + 12];   // (.rig-sw::before reaches 4 px and 6 px past each edge)
    __clear(); sw.focus(); sw.click(); await __wait(60); __run(300);
    o.after = __rows(); o.o3 = __rt('o3').length; o.focus = document.activeElement && document.activeElement.getAttribute('data-rigclock');
    __q('[data-rigclock="synth"]').click(); await __wait(60);
    o.back = __rows()[0];
    __tempo(96); await __wait(400); o.t96 = __rows()[0].say; __tempo(120); await __wait(400);
    return o;
  });
  ok(r.lab === 'Send soundLAB’s tempo to', 'the Tempo block: ' + r.lab);
  ok(J(r.rows) === J([{ name: 'MODX8+', say: 'Gets soundLAB’s tempo: 120', sw: 'true' }, { name: 'Helix', say: 'Gets soundLAB’s tempo: 120', sw: 'true' }]), 'a row per device with a plain state line: ' + J(r.rows));
  ok(r.hints.length === 2 && /UTILITY > Tempo Settings > MIDI Sync = MIDI/.test(r.hints[0]) && /Knob Flash/.test(r.hints[0]) && /Receive MIDI Clock/.test(r.hints[1]), 'the hints name the setting on the MODX and on the Helix');
  ok(!r.clash, 'no warning while there is one clock');
  ok(r.role === 'switch' && /MODX8\+/.test(r.aria) && r.tap[0] >= 44 && r.tap[1] >= 44, 'a real switch, named, 44 px to tap: ' + J(r.tap));
  ok(r.after[0].sw === 'false' && r.after[0].say === 'Off' && r.o3 === 0 && r.focus === 'synth', 'a tap switches the synth’s clock off and keeps the focus: ' + J(r.after[0]));
  ok(r.back.sw === 'true' && /120/.test(r.back.say), 'and on again');
  ok(r.t96 === 'Gets soundLAB’s tempo: 96', 'the row follows the tempo: ' + r.t96);

  console.log('# a second clock on the cables: the synth’s clock steps back for it');
  r = await page.evaluate(async () => {
    const o = {}, p = 60000 / 120 / 24;
    const chip = () => __q('#rig-btn').className.replace(/.*(rig-\w+).*/, '$1');
    const clashes = () => [...document.querySelectorAll('#panel-rig .rig-clash p')].map(x => x.textContent);
    // run the engine and let another device's clock come in on a port, tick by tick
    const feedRun = (ms, port, period, offset) => {
      const end = __T + ms; let next = __T + (offset || 0);
      while (__T < end) { __T += 5; App.clock.step(__T); while (next <= __T) { const keep = __T; __T = next; __in(port, [0xF8]); __T = keep; next += period; } }
    };
    // soundLAB's own ticks coming back (a Thru in the box), 2 ms late
    const echoRun = (ms, port) => {
      const end = __T + ms; let seen = __f8('o3').length;
      while (__T < end) {
        __T += 5; App.clock.step(__T);
        const all = __f8('o3');
        while (seen < all.length && all[seen] + 2 <= __T) { const keep = __T; __T = all[seen] + 2; __in(port, [0xF8]); __T = keep; seen++; }
      }
    };
    o.chip0 = chip();
    __clear(); echoRun(9000, 'i3'); await __wait(50);
    o.echo = { foreign: App.clock.foreign(), clash: clashes().length, chip: chip() };
    o.back = { names: App.clock.status().back, hint: App.clock.status().hints.filter(h => /comes back/.test(h)), shown: [...document.querySelectorAll('#panel-rig .rig-tempo .rig-hint')].some(x => /comes back in on MIDIIN3/.test(x.textContent)) };
    await (async () => { __T += 3000; App.clock.step(__T); })();
    __clear(); feedRun(7000, 'i3', 60000 / 100 / 24); await __wait(50);              // a Helix at 100
    o.other = { foreign: App.clock.foreign(), held: App.clock.held(), clash: clashes(), chip: chip(), title: __q('#rig-btn').title, rows: __rows().map(x => x.say),
      late: __f8('o3').filter(t => t > __T - 1500).length, helix: __f8('hx').filter(t => t > __T - 1500).length, tr: __tr('o3') };
    __T += 2500; App.clock.step(__T); __run(1200); await __wait(50);                   // it stops
    o.gone = { foreign: App.clock.foreign(), held: App.clock.held(), clash: clashes().length, chip: chip(), rows: __rows().map(x => x.say) };
    __clear(); __run(1000); o.gone.ticks = __f8('o3').length;
    __clear(); feedRun(16000, 'i3', p * 1.002); await __wait(50);                      // the same tempo on its own crystal: it drifts
    o.drift = { foreign: App.clock.foreign(), held: App.clock.held() };
    __T += 3000; App.clock.step(__T); __run(1200); await __wait(50);
    // the synth's OWN input brings a clock of another pace: it is not following
    __clear(); feedRun(7000, 'i2', 60000 / 87 / 24); await __wait(50);
    o.own = { foreign: App.clock.foreign(), clash: clashes().length, rows: __rows(), keeps: App.clock.status().rows[0].keeps, chip: chip() };
    __T += 3000; App.clock.step(__T); __run(1200); await __wait(50);
    o.end = { rows: __rows().map(x => x.say), lumi: (__by.ol || []).length };
    // a LUMI is never read as a clock
    __clear(); feedRun(6000, 'il', 60000 / 100 / 24); await __wait(50);
    o.lumi = App.clock.foreign();
    // soundLAB's ticks coming back on the SYNTH's own input (its MIDI Thru is on): nothing to say
    __T += 3000; App.clock.step(__T); __run(1200);
    __clear(); echoRun(9000, 'i2'); await __wait(50);
    o.backOwn = { names: App.clock.status().back, foreign: App.clock.foreign(), keeps: App.clock.status().rows[0].keeps };
    __T += 3000; App.clock.step(__T); __run(1200); await __wait(50);
    o.backGone = App.clock.status().back;
    return o;
  });
  ok(r.echo.foreign.length === 0 && r.echo.clash === 0 && r.echo.chip === r.chip0, 'soundLAB’s own ticks coming back are not a second clock: ' + J(r.echo));
  ok(J(r.back.names) === J(['MIDIIN3 (U6MIDI Pro)']) && r.back.hint.length === 1 && /double speed/.test(r.back.hint[0]) && r.back.shown, 'but My gear says in one line that the clock comes back there (a box that hands it on to the synth doubles it): ' + r.back.hint[0]);
  ok(r.backOwn.names.length === 0 && r.backOwn.foreign.length === 0 && !r.backOwn.keeps && r.backGone.length === 0, 'coming back on the synth’s own input (its MIDI Thru) is nothing to say: ' + J(r.backOwn));
  ok(J(r.other.foreign) === J(['MIDIIN3 (U6MIDI Pro)']) && r.other.held === 'MIDIIN3 (U6MIDI Pro)', 'a clock at another tempo is found, and the synth’s clock steps back for it: ' + J(r.other.held));
  ok(r.other.late === 0 && r.other.helix >= 60 && r.other.tr.length === 0, 'from then on the synth gets no tick of ours (no Stop either: it was not started); the Helix keeps its ticks: ' + J([r.other.late, r.other.helix, r.other.tr]));
  ok(r.other.clash[0] === 'MIDIIN3 (U6MIDI Pro) sends its own clock. soundLAB’s tempo for the synth waits, so the two do not fight. Switch that clock off and soundLAB’s takes over by itself.', 'My gear says it in one line: ' + r.other.clash[0]);
  ok(/Send MIDI Clock/.test(r.other.clash[1] || '') && /Clock Out/.test(r.other.clash[1] || ''), 'with where to switch it off: ' + r.other.clash[1]);
  ok(r.other.chip === 'rig-warn' && /tempo waits/.test(r.other.title) && r.other.rows[0] === 'On hold: MIDIIN3 (U6MIDI Pro) sends a clock of its own.' && r.other.rows[1] === 'Gets soundLAB’s tempo: 120', 'the gear chip turns amber; the synth’s row says On hold, the Helix’s row stays as it is: ' + J(r.other.rows));
  ok(r.gone.foreign.length === 0 && r.gone.held === '' && r.gone.clash === 0 && r.gone.chip !== 'rig-warn' && r.gone.rows[0] === 'Gets soundLAB’s tempo: 120' && r.gone.ticks >= 46 && r.gone.ticks <= 50, 'three seconds after that clock stops soundLAB’s takes over by itself: ' + J(r.gone));
  ok(J(r.drift.foreign) === J(['MIDIIN3 (U6MIDI Pro)']) && r.drift.held === 'MIDIIN3 (U6MIDI Pro)', 'a clock at the same tempo that slowly drifts is found too, and held for');
  ok(r.own.foreign.length === 0 && r.own.clash === 0 && r.own.keeps === true && r.own.rows[0].say === 'Gets soundLAB’s tempo (120), but keeps its own.' && r.own.chip !== 'rig-warn', 'a clock of its own from the synth’s input: its row says it keeps its own tempo (no two-clocks warning): ' + J(r.own.rows[0]));
  ok(r.end.rows[0] === 'Gets soundLAB’s tempo: 120', 'and that goes when it stops');
  ok(r.lumi.length === 0, 'a LUMI is never taken for a clock');
  ok(a.errs.length === 0, 'no page errors: ' + J(a.errs));

  console.log('# a clock that is on the cables already: the synth never gets a second one (the owner’s set-up today: a Helix on the box’s IN 3, no MIDI port of its own)');
  {
    const h = await open(browser, { helix: false });
    r = await h.page.evaluate(async () => {
      const o = {}, p100 = 60000 / 100 / 24;
      const chip = () => __q('#rig-btn').className.replace(/.*(rig-\w+).*/, '$1');
      const clashes = () => [...document.querySelectorAll('#panel-rig .rig-clash p')].map(x => x.textContent);
      const feed = (ms, port, period) => { const end = __T + ms; let next = __T; while (__T < end) { __T += 5; App.clock.step(__T); while (next <= __T) { const keep = __T; __T = next; __in(port, [0xF8]); __T = keep; next += period; } } };
      App.switchTo('rig'); await __wait(450);
      __sim(70000); __run(1000); await __wait(50);
      o.first = { rows: __rows(), ticks: __f8('o3').length };
      // one stray tick is not a clock
      App.clock.set('synth', false); await __wait(30); __run(100);
      __in('i3', [0xF8]); __run(1000);
      App.clock.set('synth', true); await __wait(30); __clear(); __run(1000);
      o.stray = { held: App.clock.held(), ticks: __f8('o3').length };
      // the synth's clock is off, the Helix runs its own clock, then the switch goes on
      App.clock.set('synth', false); await __wait(30); __run(100);
      feed(1500, 'i3', p100);
      App.clock.set('synth', true); await __wait(30);
      __clear(); feed(4000, 'i3', p100); await __wait(60);
      o.held = { name: App.clock.held(), on: App.clock.on, got: (__by.o3 || []).length, rows: __rows(), clash: clashes(), chip: chip(), title: __q('#rig-btn').title,
        why: App.clock.why('synth'), hints: App.clock.status().hints, btn: __q('#mh-clock') ? __q('#mh-clock').textContent : null };
      // Play and Stop in the top bar while it is on hold: nothing reaches the synth
      __clear(); App.emit('transport:master', { playing: true, action: 'play' }); feed(800, 'i3', p100);
      App.emit('transport:master', { playing: false, action: 'stop' }); feed(400, 'i3', p100);
      o.play = (__by.o3 || []).length;
      // that clock stops: still nothing for three seconds, then soundLAB's takes over by itself
      __clear(); __run(2900);
      o.wait = { held: App.clock.held(), got: (__by.o3 || []).length };
      __run(400); await __wait(60);
      o.over = { held: App.clock.held(), on: App.clock.on, rows: __rows(), clash: clashes().length, chip: chip(), btn: __q('#mh-clock') ? __q('#mh-clock').textContent : null };
      __clear(); __run(1000); o.over.ticks = __f8('o3').length; o.over.tr = __tr('o3');
      // found while soundLAB sends and the synth was started: a Stop first, then no tick
      App.emit('transport:master', { playing: true, action: 'play' }); __run(500);
      o.started = __tr('o3');
      __clear(); feed(7000, 'i3', p100); await __wait(60);
      o.found = { held: App.clock.held(), on: App.clock.on, tr: __tr('o3'), late: __f8('o3').filter(t => t > __T - 1500).length, rows: __rows().map(x => x.say) };
      App.emit('transport:master', { playing: false, action: 'stop' }); feed(300, 'i3', p100);
      o.found.again = __tr('o3');
      __run(3400); await __wait(30);
      // never: a LUMI's ticks, or the synth's own input
      App.clock.set('synth', false); await __wait(30); __run(100);
      feed(1500, 'il', p100); feed(1500, 'i2', p100);
      App.clock.set('synth', true); await __wait(30); __clear(); __run(1000);
      o.never = { held: App.clock.held(), ticks: __f8('o3').length, lumi: (__by.ol || []).length };
      return o;
    });
    ok(J(r.first.rows) === J([{ name: 'MODX8+', say: 'Gets soundLAB’s tempo: 120', sw: 'true' }]) && r.first.ticks >= 46, 'with nothing else on the cables the synth gets soundLAB’s clock: ' + J(r.first));
    ok(r.stray.held === '' && r.stray.ticks >= 46 && r.stray.ticks <= 50, 'one stray tick is not a clock: ' + J(r.stray));
    ok(r.held.name === 'MIDIIN3 (U6MIDI Pro)' && r.held.got === 0 && r.held.on === false, 'switched on while another clock runs: the synth gets not one byte: ' + J([r.held.name, r.held.got, r.held.on]));
    ok(J(r.held.rows) === J([{ name: 'MODX8+', say: 'On hold: MIDIIN3 (U6MIDI Pro) sends a clock of its own.', sw: 'true' }]), 'its row says On hold and whose clock it is; the switch stays on: ' + J(r.held.rows));
    ok(/^MIDIIN3 \(U6MIDI Pro\) sends its own clock\. soundLAB’s tempo for the synth waits/.test(r.held.clash[0] || '') && /Send MIDI Clock/.test(r.held.clash[1] || ''), 'the sheet’s first line says why and where to switch that clock off: ' + J(r.held.clash));
    ok(r.held.chip === 'rig-warn' && /tempo waits/.test(r.held.title) && r.held.hints.length === 0, 'the gear chip is amber and names it; no "make the MODX follow" hint while on hold: ' + r.held.title);
    ok(/MIDIIN3 \(U6MIDI Pro\) sends a clock of its own/.test(r.held.why) && r.held.btn === 'Clock out: on hold · another clock runs', 'the MIDI page’s button and the plain reason say the same: ' + J([r.held.btn, r.held.why]));
    ok(r.play === 0, 'Play and Stop in the top bar reach the synth with nothing while it is on hold: ' + r.play);
    ok(r.wait.held === 'MIDIIN3 (U6MIDI Pro)' && r.wait.got === 0, 'that clock stops: still nothing for the first three seconds: ' + J(r.wait));
    ok(r.over.held === '' && r.over.on === true && r.over.rows[0].say === 'Gets soundLAB’s tempo: 120' && r.over.clash === 0 && r.over.chip !== 'rig-warn' && /^Clock out: on · 120 BPM/.test(r.over.btn || ''), 'then soundLAB’s clock takes over by itself: ' + J([r.over.rows[0].say, r.over.btn]));
    ok(r.over.ticks >= 46 && r.over.ticks <= 50 && r.over.tr.length === 0, '24 ticks a beat again, no Start by itself: ' + J([r.over.ticks, r.over.tr]));
    ok(J(r.started) === J([0xFA]) && r.found.held === 'MIDIIN3 (U6MIDI Pro)' && J(r.found.tr) === J([0xFC]) && r.found.late === 0, 'found while soundLAB sends and the synth was started: one Stop, then no tick: ' + J(r.found));
    ok(J(r.found.again) === J([0xFC]) && r.found.rows[0] === 'On hold: MIDIIN3 (U6MIDI Pro) sends a clock of its own.', 'Stop in the top bar sends no second Stop');
    ok(r.never.held === '' && r.never.ticks >= 46 && r.never.lumi === 0, 'a LUMI’s ticks and the synth’s own input hold nothing: ' + J(r.never));
    ok(h.errs.length === 0, 'no page errors: ' + J(h.errs));
    await h.ctx.close();
  }

  console.log('# one window drives the gear: the other sends no clock');
  {
    const w2 = await open(browser, { ctx: a.ctx });
    const p2 = w2.page;
    r = await p2.evaluate(async () => {
      await __wait(1700);
      __sim(20000); __clear(); __run(500);
      App.emit('transport:master', { playing: true, action: 'play' }); __run(100); App.emit('transport:master', { playing: false, action: 'stop' });
      App.switchTo('rig'); await __wait(100);
      return { owner: App.rig.owner, sent: Object.keys(__by).filter(k => __rt(k).length), on: App.clock.on, rows: __rows(), why: App.clock.why('synth') };
    });
    ok(r.owner === false && r.sent.length === 0 && r.on === false, 'the second window sends no tick and no Start: ' + J(r.sent));
    ok(r.rows.length === 2 && r.rows.every(x => x.say === 'The other soundLAB window sends it.') && /Another soundLAB window/.test(r.why), 'and says who does: ' + J(r.rows.map(x => x.say)));
    await p2.bringToFront();
    await p2.click('#rig-take');
    await p2.waitForFunction(() => App.rig.owner === true);
    await page.waitForFunction(() => App.rig.owner === false);
    r = await p2.evaluate(async () => { await __wait(50); __clear(); __run(300); return { o3: __f8('o3').length, on: App.clock.on }; });
    const first = await page.evaluate(async () => { await __wait(50); __clear(); __run(300); return { sent: Object.keys(__by).filter(k => __rt(k).length), on: App.clock.on }; });
    ok(r.o3 > 10 && r.on && first.sent.length === 0 && first.on === false, 'the window that takes the gear takes the clock, the first one lets go');
    ok(w2.errs.length === 0, 'no page errors in the second window: ' + J(w2.errs));
    await a.ctx.close();
  }

  console.log('# a synth that never answered gets nothing; picked by hand it does');
  {
    const b = await open(browser, { modx: false, helix: false });
    r = await b.page.evaluate(async () => {
      const o = {};
      __sim(10000); __clear(); __run(500);
      o.info = SLMidiHub.api.outInfo(); o.sent = Object.keys(__by).filter(k => __rt(k).length); o.on = App.clock.on; o.why = App.clock.why('synth');
      App.switchTo('rig'); await __wait(100);
      o.block = !!__q('#panel-rig .rig-tempo'); o.status = App.clock.status().rows.length;
      App.switchTo('midihub'); await __wait(60); SLMidiHub.api.view('controls'); await __wait(30);
      o.btn = __q('#mh-clock').textContent;
      SLMidiHub.api.pickOut('om'); await __wait(40); __clear(); __run(300);
      o.hand = __f8('om').length; o.btn2 = __q('#mh-clock').textContent;
      App.switchTo('rig'); await __wait(100); o.rows = __rows();
      return o;
    });
    ok(r.info.name === 'MODX-1' && r.info.trusted === false && r.sent.length === 0 && r.on === false, 'a port that is only named like a synth and never answered: no clock: ' + J([r.info.name, r.sent]));
    ok(!r.block && r.status === 0 && /waiting for the synth/.test(r.btn) && /Nothing answered on MODX-1/.test(r.why), 'no row in My gear, and the MIDI page says it waits: ' + r.btn);
    ok(r.hand > 10 && /on · 120 BPM/.test(r.btn2) && r.rows.length === 1 && r.rows[0].sw === 'true', 'picked by hand, it gets the clock and its row: ' + J(r.rows));
    ok(b.errs.length === 0, 'no page errors: ' + J(b.errs));
    await b.ctx.close();
  }

  console.log('# nothing before MIDI is connected');
  {
    const c = await open(browser, { wanted: false });
    r = await c.page.evaluate(async () => {
      await __wait(400);
      App.switchTo('rig'); await __wait(80);
      return { ready: App.midi.ready, on: App.clock.on, rows: App.clock.status().rows.length, block: !!__q('#panel-rig .rig-tempo'), sent: Object.keys(__by).filter(k => __by[k].length), why: App.clock.why('synth') };
    });
    ok(r.ready === false && r.on === false && r.rows === 0 && !r.block && r.sent.length === 0, 'not connected: no clock, no Tempo block, not one byte: ' + J(r));
    ok(/Connect your gear first/.test(r.why), 'the reason is plain: ' + r.why);
    // connecting brings it by itself
    await c.page.click('#rig-connect');
    await c.page.waitForFunction(() => App.midi.ready);
    await c.page.evaluate(() => App.rig.settled());
    await c.page.waitForFunction(() => App.clock.on, null, { timeout: 5000 });
    r = await c.page.evaluate(async () => { await __wait(150); return { o3: __f8('o3').length, rows: __rows().map(x => x.name) }; });
    ok(r.o3 > 0 && J(r.rows) === J(['MODX8+', 'Helix']), 'after Connect my gear the clock starts and the rows are there: ' + J(r.rows));
    ok(c.errs.length === 0, 'no page errors: ' + J(c.errs));
    await c.ctx.close();
  }

  console.log('# a Worker that is late, or never starts: the page’s own timer keeps the clock going');
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await ctx.addInitScript(gear, { seed: {}, helix: true });
    await ctx.addInitScript(() => {            // every Worker of this page is made, and stays silent
      window.__workers = 0;
      window.Worker = function () { window.__workers++; this.onmessage = null; this.postMessage = function () {}; this.terminate = function () {}; this.addEventListener = function () {}; this.removeEventListener = function () {}; };
    });
    const d = await open(browser, { ctx });
    await d.page.waitForFunction(() => App.clock.on && __f8('o3').length > 0, null, { timeout: 8000 }).catch(() => {});
    r = await d.page.evaluate(async () => { __clear(); await __wait(600); const g = __gaps(__f8('o3')); return { n: __f8('o3').length, workers: window.__workers, max: g.length ? Math.max(...g) : 0 }; });
    ok(r.workers >= 1 && r.n >= 15 && Math.abs(r.max - 60000 / 120 / 24) < 0.01, 'no Worker tick ever comes: ' + r.n + ' ticks in 0.6 s all the same, each on its own time (' + r.max.toFixed(3) + ' ms apart)');
    ok(d.errs.length === 0, 'no page errors: ' + J(d.errs));
    await ctx.close();
  }

  console.log('# Helix Link alone cannot set the tempo: My gear says so');
  {
    const d = await open(browser, { helix: false });
    r = await d.page.evaluate(async () => {
      const br = SLHelix.bridge; br.open = true; br.status = { route: 'usb' };        // Helix Link is connected, the Helix has no MIDI port
      App.emit('rig', {}); await __wait(50);
      App.switchTo('rig'); await __wait(100);
      const rows = __rows();
      const o = { rows, mode: SLHelix.clock.mode(), targets: App.clock.targets().map(t => t.kind), why: App.clock.why('helix') };
      // ... but its MIDI IN can hang on a port of the MIDI box: no name says which, so My gear asks
      const sel = () => document.getElementById('rig-helixout'), pick = (v) => { const el = sel(); el.focus(); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
      o.label = sel().closest('label').firstChild.textContent; o.options = [...sel().options].map(x => x.textContent);
      o.refused = ['MIDIOUT3 (U6MIDI Pro)', 'ROLI LUMI Keys BLOCK', 'MODX-1', 'Microsoft GS Wavetable Synth', 'No such port'].map(n => App.clock.helixOut(n));
      o.still = App.clock.helixOut();
      __clear(); await __wait(300); o.before = [__f8('o1').length, __f8('o2').length];
      pick('MIDIOUT2 (U6MIDI Pro)'); await __wait(200);
      o.rows2 = __rows(); o.targets2 = App.clock.targets().map(t => t.kind + ':' + t.mode + ':' + t.name); o.store = App.store.get('rig.clock');
      o.hints = App.clock.status().hints; o.focus = document.activeElement && document.activeElement.id;
      __clear(); await __wait(500);
      App.emit('transport:master', { playing: true, recording: false, owner: 'test', action: 'play' }); await __wait(200);
      App.emit('transport:master', { playing: false, recording: false, owner: 'test', action: 'stop' }); await __wait(60);
      o.o2 = __f8('o2').length; o.o3 = __f8('o3').length; o.o1 = (__by.o1 || []).length;
      o.o2other = (__by.o2 || []).filter(x => !(x.b.length === 1 && x.b[0] === 0xF8)).length; o.o3tr = __tr('o3');
      o.sameTimes = JSON.stringify(__f8('o2')) === JSON.stringify(__f8('o3'));
      // its own switch, and the port taken away again
      __q('#panel-rig .rig-sw[data-rigclock="helix"]').click(); await __wait(150); __clear(); await __wait(300);
      o.off = [__rows()[1], __f8('o2').length, __f8('o3').length > 0];
      __q('#panel-rig .rig-sw[data-rigclock="helix"]').click(); await __wait(150);
      // the synth moves onto that port: never two devices' clock on one port
      SLMidiHub.api.pickOut('o2'); await __wait(250);
      o.taken = { rows: __rows().map(x => x.name + ':' + x.say), targets: App.clock.targets().map(t => t.kind + ':' + t.name), options: [...sel().options].map(x => x.textContent) };
      SLMidiHub.api.pickOut('auto'); await __wait(250);
      o.back = App.clock.targets().map(t => t.kind + ':' + t.name);
      pick(''); await __wait(200);
      o.rows3 = __rows(); o.store3 = App.store.get('rig.clock'); __clear(); await __wait(250); o.o2none = __f8('o2').length;
      br.open = false;
      return o;
    });
    ok(r.mode === 'none' && J(r.targets) === J(['synth']), 'no Helix MIDI port: the Helix is no target');
    ok(r.rows.length === 2 && r.rows[1].name === 'Helix' && r.rows[1].sw === null && r.rows[1].say === 'Its tempo needs a MIDI cable (USB, or MIDI IN). Helix Link cannot set it.', 'its row has no switch and says why: ' + J(r.rows[1]));
    ok(/MIDI cable/.test(r.why), 'why(): ' + r.why);
    console.log('# ... until its MIDI IN is plugged into the MIDI box and My gear is told which port');
    ok(/Its MIDI IN is plugged into/.test(r.label) && J(r.options) === J(['Nothing', 'U6MIDI Pro', 'MIDIOUT2 (U6MIDI Pro)']), 'My gear asks, and offers the free ports of the box only: ' + J(r.options));
    ok(r.refused.every(x => x === false) && r.still === '' && J(r.before) === J([0, 0]), 'never the synth’s port, a LUMI, a named device or a port that is not there: ' + J(r.refused));
    ok(J(r.targets2) === J(['synth:midi:MIDIOUT3 (U6MIDI Pro)', 'helix:cable:MIDIOUT2 (U6MIDI Pro)']) && r.store.helixOut === 'MIDIOUT2 (U6MIDI Pro)' && r.rows2[1].sw === 'true' && /Gets soundLAB’s tempo: 120/.test(r.rows2[1].say),
      'picked: the Helix gets soundLAB’s tempo on that port, with its own switch: ' + J([r.targets2, r.rows2[1]]));
    ok(r.o2 >= 10 && r.sameTimes && r.o2other === 0 && J(r.o3tr) === J([0xFA, 0xFC]) && r.o1 === 0, 'ticks only on that port, the same ones the synth gets (' + r.o2 + '); Start and Stop go to the synth alone: ' + J([r.o2other, r.o3tr, r.o1]));
    ok(r.hints.some(h => /Receive MIDI Clock/.test(h)) && r.focus === 'rig-helixout', 'with the Helix’s one setting; the list keeps the focus: ' + J([r.focus]));
    ok(r.off[0].sw === 'false' && r.off[0].say === 'Off' && r.off[1] === 0 && r.off[2], 'its switch off: no tick on that port, the synth keeps its own: ' + J(r.off));
    ok(J(r.taken.targets) === J(['synth:MIDIOUT2 (U6MIDI Pro)']) && /is the synth’s port now/.test(r.taken.rows[1] || '') && J(r.back) === J(['synth:MIDIOUT3 (U6MIDI Pro)', 'helix:MIDIOUT2 (U6MIDI Pro)']),
      'the synth moved onto that port: one clock there, the Helix’s row says why; moved back, the Helix has it again: ' + J([r.taken.rows, r.back]));
    ok(r.rows3[1].sw === null && !r.store3.helixOut && r.o2none === 0, '“Nothing” again: no tick there, the row is as before');
    ok(d.errs.length === 0, 'no page errors: ' + J(d.errs));
    await d.ctx.close();
  }

  console.log('# the phone app (one shared output, no timestamps): a Helix gets taps through its gate, a synth ticks when due');
  for (const dev of ['Helix Stadium XL', 'MODX8+']) {
    const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 } });
    await ctx.addInitScript((name) => {
      ['help.seen', 'help.done', 'qz.landed', 'midi.wanted'].forEach(k => localStorage.setItem('guitarlab.' + k, 'true'));
      localStorage.setItem('guitarlab.met.bpm', '120');
      window.__posts = []; window.__T = 0;
      window.SoundLabMidi = { post: json => { const m = JSON.parse(json); window.__posts.push(m); if (m.cmd === 'init') setTimeout(() => window.__glMIDI.onports({ inputs: [], outputs: [{ id: 7, name: name }] }), 10); } };
      window.__sends = () => window.__posts.filter(m => m.cmd === 'send').map(m => m.data.join(' '));
      window.__wait = (ms) => new Promise(r => setTimeout(r, ms));
    }, dev);
    const p = await ctx.newPage(), errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.goto(env.URL);
    await p.waitForFunction(() => window.App && App.clock && App.midi && App.midi.ready && App.midi.hasOutput && App.rig.owner === true, null, { timeout: 8000 });
    if (dev === 'MODX8+') {
      r = await p.evaluate(async () => {
        await __wait(100);
        App.clock.test({ now: () => window.__T }); window.__T = 10000; App.clock.refresh();
        window.__posts.length = 0;
        let late = 0;
        for (let t = 10000; t < 11000; t += 5) { window.__T = t; App.clock.step(t); }
        const n = __sends().filter(x => x === '248').length;
        App.emit('transport:master', { playing: true, action: 'play' }); window.__T += 5; App.clock.step(window.__T); window.__T += 25; App.clock.step(window.__T);
        App.emit('transport:master', { playing: false, action: 'stop' });
        return { platform: App.midi.platform, n, tr: __sends().filter(x => x === '250' || x === '252'), t: App.clock.targets() };
      });
      ok(r.platform === 'android' && r.n >= 47 && r.n <= 49, 'a synth on the phone app’s one output: 48 ticks a second, each sent when it is due (' + r.n + ')');
      ok(J(r.tr) === J(['250', '252']), 'with Start and Stop: ' + J(r.tr));
    } else {
      r = await p.evaluate(async () => {
        // (the phone's MIDI can be up before the Helix page is built: the page missed that news then)
        SLHelix.midi.mode = 'none';
        const o = { platform: App.midi.platform, mode: SLHelix.clock.mode(), targets: App.clock.targets().map(t => t.kind), status: App.clock.status().rows.map(x => x.kind + ':' + x.mode + ':' + x.say) };
        await __wait(200); o.f8 = __sends().filter(x => x === '248').length;
        window.__posts.length = 0;
        App.store.set('met.bpm', 150); App.emit('tempo', { bpm: 150, source: 'test' });
        await __wait(600 + 3 * 400 + 300);
        o.disarmed = __sends();
        SLHelix.arm(); window.__posts.length = 0;
        App.store.set('met.bpm', 200); App.emit('tempo', { bpm: 200, source: 'test' });
        await __wait(600 + 3 * 300 + 300);
        o.taps = __sends(); o.say = App.clock.status().rows.map(x => x.say);
        App.clock.set('helix', false); window.__posts.length = 0;
        App.store.set('met.bpm', 120); App.emit('tempo', { bpm: 120, source: 'test' });
        await __wait(900);
        o.off = __sends();
        return o;
      });
      ok(r.platform === 'android' && r.mode === 'taps' && r.targets.length === 0 && r.f8 === 0, 'a Helix on the phone app’s one output: no ticks (they would wobble there): ' + J([r.mode, r.targets, r.f8]));
      ok(/^helix:taps:Tempo by taps, while its output is armed/.test(r.status[0]) && r.status.length === 1, 'My gear says how: ' + J(r.status));
      ok(r.disarmed.length === 0, 'disarmed: a tempo change sends nothing: ' + J(r.disarmed));
      ok(J(r.taps) === J(['176 64 127', '176 64 127', '176 64 127', '176 64 127']) && /four taps/.test(r.say[0]), 'armed: four taps of Tap after the tempo settles: ' + J(r.taps));
      ok(r.off.length === 0, 'switched off: no taps');
    }
    ok(errs.length === 0, 'no page errors (' + dev + '): ' + J(errs));
    await ctx.close();
  }

  console.log('# gear that came up without an event reaching the clock (a slow start): it starts by itself within a few seconds');
  {
    const t = await open(browser, { wanted: false });
    r = await t.page.evaluate(async () => {
      const o = { before: App.clock.on, ready0: App.midi.ready };
      // what a slow start does: these events fire while js/clock.js has no listener yet
      const bus = App.emit, deaf = { 'midi:state': 1, 'rig': 1, 'helix:midi': 1, 'midihub:out': 1 };
      App.emit = function (ev, d) { if (deaf[ev]) { o.missed = (o.missed || 0) + 1; return; } return bus.apply(App, arguments); };
      await App.midi.enable();
      await __wait(300);
      o.early = App.clock.on; o.ready = App.midi.ready; o.owner = App.rig.owner;
      const t0 = performance.now();
      while (performance.now() - t0 < 5000 && !(App.clock.on && __f8('hx').length > 0)) await __wait(50);
      o.on = App.clock.on; o.ms = Math.round(performance.now() - t0); o.hx = __f8('hx').length; o.lumi = (__by.ol || []).filter(x => x.b.length === 1 && x.b[0] >= 0xF8).length;
      App.emit = bus;
      return o;
    });
    ok(!r.before && !r.ready0 && r.ready && r.owner === true && r.missed >= 1, 'MIDI came up and no event reached the clock: ' + J([r.ready, r.owner, r.missed]));
    ok(r.on && r.hx > 0 && r.ms < 4500 && r.lumi === 0, 'the clock found its gear by itself (' + r.ms + ' ms) and the Helix gets its ticks: ' + J([r.on, r.hx]));
    ok(t.errs.length === 0, 'no page errors: ' + J(t.errs));
    await t.ctx.close();
  }

  console.log('# the real top bar drives it: Play and Stop there are Start and Stop on the cable (js/transport.js + js/clock.js together)');
  {
    const t = await open(browser, {});
    await t.page.waitForFunction(() => App.transport && App.clock.on && __f8('o3').length > 0, null, { timeout: 8000 }).catch(() => {});
    r = await t.page.evaluate(async () => {
      const o = {};
      const until = async (fn, ms) => { const t0 = performance.now(); while (performance.now() - t0 < (ms || 5000)) { if (fn()) return true; await __wait(40); } return false; };
      App.switchTo('pads'); await __wait(200); __clear();
      o.target = App.transport.state().target;
      document.getElementById('tp-play').click();                 // a page with nothing to play: the click
      o.clickOn = await until(() => App.metronome.running() && __tr('o3').length > 0);
      o.click = __tr('o3');
      document.getElementById('tp-stop').click();                 // Stop everything
      o.clickOff = await until(() => !App.metronome.running() && __tr('o3').length > 1);
      o.clickEnd = __tr('o3');
      App.switchTo('jam'); await __wait(300); __clear();
      document.getElementById('tp-play').click();
      o.jamOn = await until(() => App.transport.state().playing && App.transport.state().owner === 'jam' && __tr('o3').length > 0, 8000);
      o.jam = __tr('o3');
      App.switchTo('pads'); await __wait(200);                    // the band plays on on another page
      o.away = __tr('o3');
      document.getElementById('tp-stop').click();
      o.jamOff = await until(() => !App.transport.state().playing && __tr('o3').length > 1);
      o.jamEnd = __tr('o3');
      o.hx = __tr('hx'); o.ticks = __f8('o3').length > 0 && __f8('hx').length > 0;
      o.lumi = (__by.ol || []).filter(x => x.b.length === 1 && x.b[0] >= 0xF8).length;
      return o;
    });
    ok(r.target === 'met' && r.clickOn && J(r.click) === J([0xFA]), 'Play in the top bar on a page with no player starts the click, and the synth gets one Start: ' + J(r.click));
    ok(r.clickOff && J(r.clickEnd) === J([0xFA, 0xFC]), 'Stop everything ends the click, and the synth gets one Stop: ' + J(r.clickEnd));
    ok(r.jamOn && J(r.jam) === J([0xFA]) && J(r.away) === J([0xFA]), 'Play on Jam starts the band: one Start, and nothing more when the page is left: ' + J(r.away));
    ok(r.jamOff && J(r.jamEnd) === J([0xFA, 0xFC]), 'Stop everything from another page: one Stop: ' + J(r.jamEnd));
    ok(r.hx.length === 0 && r.ticks && r.lumi === 0, 'the Helix got ticks only, the LUMI nothing');
    ok(t.errs.length === 0, 'no page errors: ' + J(t.errs));
    await t.ctx.close();
  }

  await browser.close();
  console.log(fails ? '\n' + fails + ' of ' + checks + ' checks FAILED' : '\nALL ' + checks + ' checks pass');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error('Error:', e); process.exit(1); });
