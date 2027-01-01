// THE RIG (3.0, js/rig.js): the one wiring between the keyboards and the gear, against a
// copy of the owner's real set-up of 2026-12-31:
//   - a LUMI on USB ("ROLI LUMI Keys BLOCK", input + output);
//   - a CME U6MIDI Pro box (three inputs, three outputs, plain port names);
//   - a MODX8+ behind the box: it hears "MIDIOUT3 (U6MIDI Pro)" and its answers (and its own
//     keys) come back on "MIDIIN2 (U6MIDI Pro)";
//   - the MODX's USB port "MODX-1", which carries nothing (the MODX is set to MIDI cables);
//   - Windows' Wavetable synth and a Helix port, which are never asked anything.
// Checks: the synth is found through the box by asking (who is asked, who never is), the
// LUMI then plays the MODX's keyboard Parts from EVERY page while soundLAB stays quiet for
// those keys, the one switch (soundLAB | Synth | Both), key lights go to the LUMI only (never
// to the synth, whatever output was selected), the MODX's own keys are neither doubled by
// soundLAB nor sent back by Thru, a held key survives a window that loses focus (All notes
// off stops it), the synth switched off = the LUMI plays soundLAB by itself and goes back
// when the synth answers again, the Synth out follows the port NAME when Windows gives the
// ports new ids (never another device), one window drives the gear and the window that is
// used takes it, the lowest-key double-tap starts switched off once, the My gear sheet.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const env = require('./env');
let fails = 0, checks = 0;
function ok(c, msg) { checks++; if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }
const J = JSON.stringify;
const SYX = Array.from(fs.readFileSync(path.join(__dirname, 'fixtures', 'modx-rule-readback.syx')));
const OUT3 = 'MIDIOUT3 (U6MIDI Pro)', IN2 = 'MIDIIN2 (U6MIDI Pro)';

// the stand-in rig, in every page of a context (each page = its own computer side of the cables)
function rigScript({ syx, seed, wanted }) {
  window.__rawIdentity = true;                       // tests/env.js: this suite's own ports do the talking
  if (!sessionStorage.getItem('rig.seeded')) {       // once per tab (a reload keeps what the app saved)
    sessionStorage.setItem('rig.seeded', '1');
    if (!localStorage.getItem('guitarlab.help.seen')) {
      ['help.seen', 'help.done', 'qz.landed'].forEach(k => localStorage.setItem('guitarlab.' + k, 'true'));
      if (wanted !== false) localStorage.setItem('guitarlab.midi.wanted', 'true');
      for (const k in seed) localStorage.setItem('guitarlab.' + k, JSON.stringify(seed[k]));
    }
  }
  const msgs = []; let st = -1;
  for (let i = 0; i < syx.length; i++) { if (syx[i] === 0xF0) st = i; else if (syx[i] === 0xF7 && st >= 0) { msgs.push(syx.slice(st, i + 1)); st = -1; } }
  window.__by = {}; window.__modxOn = true; window.__asks = 0;
  const inp = (id, name) => ({ id, name, state: 'connected', onmidimessage: null });
  const I = { i1: inp('i1', 'U6MIDI Pro'), i2: inp('i2', 'MIDIIN2 (U6MIDI Pro)'), i3: inp('i3', 'MIDIIN3 (U6MIDI Pro)'), im: inp('im', 'MODX-1'), il: inp('il', 'ROLI LUMI Keys BLOCK') };
  const feed = (port, b, ms) => setTimeout(() => { if (port.onmidimessage) port.onmidimessage({ data: new Uint8Array(b) }); }, ms || 1);
  // the MODX8+ behind OUT 3: its answers come back on IN 2 (only while it is switched on). It
  // answers "who are you?" only as F0 7E 00 06 01 F7, like the real one (suite modxreal has
  // the rest of what was measured: its speed, its clock, its answers in the middle of a read)
  const modx = (a) => {
    if (!window.__modxOn) return;
    if (a.length === 6 && a[0] === 0xF0 && a[1] === 0x7E && a[2] === 0x00 && a[3] === 0x06 && a[4] === 0x01) { feed(I.i2, [0xF0, 0x7E, 0x00, 0x06, 0x02, 0x43, 0x00, 0x41, 0x6A, 0x06, 0x00, 0x00, 0x00, 0x7F, 0xF7], 3); return; }
    if (a[0] === 0xF0 && a[1] === 0x43 && (a[2] & 0xF0) === 0x20 && a[6] === 0x0E && a[7] === 0x25) msgs.forEach((m, i) => feed(I.i2, m, 3 + i * 0.2));
  };
  const out = (id, name, dev) => ({ id, name, state: 'connected', send: b => { const a = Array.from(b); (window.__by[id] = window.__by[id] || []).push(a); if (dev) dev(a); } });
  const O = [out('o1', 'U6MIDI Pro'), out('o2', 'MIDIOUT2 (U6MIDI Pro)'), out('o3', 'MIDIOUT3 (U6MIDI Pro)', modx), out('om', 'MODX-1'),
    out('ol', 'ROLI LUMI Keys BLOCK'), out('gs', 'Microsoft GS Wavetable Synth'), out('hx', 'Helix Stadium XL')];
  const access = window.__access = { inputs: new Map(Object.keys(I).map(k => [k, I[k]])), outputs: new Map(O.map(o => [o.id, o])), sysexEnabled: true, onstatechange: null };
  navigator.requestMIDIAccess = () => { window.__asks++; return Promise.resolve(access); };
  window.__in = (id, bytes) => { const p = access.inputs.get(id); if (p && p.onmidimessage) p.onmidimessage({ data: new Uint8Array(bytes) }); };
  window.__lumi = (bytes) => window.__in('il', bytes);
  window.__wait = (ms) => new Promise(r => setTimeout(r, ms));
  window.__clear = () => { Object.keys(window.__by).forEach(k => { window.__by[k].length = 0; }); };
  const IDQ = a => a.length === 6 && a[0] === 0xF0 && a[1] === 0x7E && a[4] === 0x01;
  window.__asked = () => Object.keys(window.__by).filter(k => window.__by[k].some(IDQ));
  // the musical messages a port got (notes, bends, CCs but the all-notes-off kind)
  window.__got = (id) => (window.__by[id] || []).filter(b => b[0] >= 0x80 && b[0] < 0xF0 && !((b[0] & 0xF0) === 0xB0 && [120, 121, 123].includes(b[1]))).map(b => b.join(' '));
  window.__notes = (id) => (window.__by[id] || []).filter(b => (b[0] & 0xF0) === 0x90 && b[2] > 0).length;
  window.__q = (s) => document.querySelector(s);
  window.__play = async (bytes, ms) => { window.__lumi(bytes); await window.__wait(ms || 40); };
  // one LUMI key down and up; says where it went and whether soundLAB kept quiet for it
  window.__key = async (n) => {
    const mutes = []; const fn = d => { if (d.on) mutes.push(!!d.mute); };
    App.on('midi:note', fn);
    window.__clear(); await window.__play([0x90, n, 90]); await window.__play([0x80, n, 0]);
    const o = { o3: window.__got('o3'), om: window.__got('om'), o1: window.__got('o1'), o2: window.__got('o2'), quiet: mutes.join() };
    return o;
  };
}
const fanOf = (parts, n) => parts.map(p => (0x90 + p - 1) + ' ' + n + ' 90').concat(parts.map(p => (0x80 + p - 1) + ' ' + n + ' 0'));

async function open(browser, opts) {
  opts = opts || {};
  const ctx = opts.ctx || await browser.newContext({ viewport: { width: 1280, height: 900 } });
  if (!opts.ctx) await ctx.addInitScript(rigScript, { syx: SYX, seed: opts.seed || {}, wanted: opts.wanted });
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(env.URL);
  await page.waitForFunction(() => window.App && App.rig && App.midi && App.active);
  if (opts.wanted !== false) {
    await page.waitForFunction(() => App.midi.ready);
    await page.evaluate(() => App.rig.settled());
  }
  return { ctx, page, errs };
}

(async () => {
  const browser = await chromium.launch({ executablePath: env.CHROMIUM, args: ['--autoplay-policy=no-user-gesture-required'] });

  // his stored state of 2026-12-30: the selected output (where the key lights went) was the MIDI box
  let { ctx, page, errs } = await open(browser, { seed: { 'midi.outputId': 'o3', 'midi.outputName': OUT3, 'lights.on': true } });

  console.log('# the synth is found through the MIDI box, by asking');
  const a = await page.evaluate(async () => {
    await __wait(1700);                                   // the LUMI's painter gives up (1.5 s), then note lights
    const st = App.rig.status(), hub = SLMidiHub.api.outInfo();
    return {
      home: App.active, asked: __asked().sort(), rec: App.rig.found('MIDIOUT3 (U6MIDI Pro)'), usb: App.rig.found('MODX-1'),
      out: hub, synthIn: App.rig.synthIn('MIDIIN2 (U6MIDI Pro)'), profile: App.store.get('midihub.profile', null),
      label: st.synth.label, modx: st.synth.modx, toSynth: st.toSynth, keys: st.keys,
      chip: __q('#rig-btn').className, title: __q('#rig-btn').title,
      lights: { lumi: __notes('ol'), o1: __notes('o1'), o2: __notes('o2'), o3: __notes('o3'), om: __notes('om'), gs: __notes('gs'), hx: (__by.hx || []).length },
      display: App.midi.displayState, sysexToLumiOnly: ['o1', 'o2', 'o3', 'om', 'gs', 'hx'].every(k => !(__by[k] || []).some(b => b[0] === 0xF0 && b[1] !== 0x7E))
    };
  });
  ok(J(a.asked) === J(['o1', 'o2', 'o3', 'om']), 'the plain outputs are asked who they are; the LUMI, Windows\u2019 Wavetable synth and the Helix never: ' + J(a.asked));
  ok(a.rec && a.rec.in === IN2 && a.rec.kind === 'modx' && a.rec.label === 'MODX8+' && !a.usb, 'the MODX8+ answered on MIDIIN2: that pair is kept by port name; the silent USB port is not taken for it: ' + J(a.rec));
  ok(!a.out.none && a.out.name === OUT3 && a.out.trusted && !a.out.picked && a.label === 'MODX8+' && a.modx, 'the Synth out is MIDIOUT3 by itself (nothing was picked by hand), named MODX8+: ' + J(a.out));
  ok(a.synthIn && a.profile === 'yamaha', 'MIDIIN2 counts as the synth\u2019s own keys; the Device was never chosen, so it is Yamaha MODX now: ' + J([a.synthIn, a.profile]));
  ok(a.keys === 'synth' && a.toSynth && /rig-ok/.test(a.chip) && /LUMI \+ MODX8\+/.test(a.title), 'the top-bar button says what is connected: ' + J([a.chip, a.title]));
  ok(a.lights.lumi > 0 && a.lights.o1 + a.lights.o2 + a.lights.o3 + a.lights.om + a.lights.gs === 0 && a.lights.hx === 0 && a.sysexToLumiOnly,
    'key lights go to the LUMI only: no “light” note reached the MIDI box, the MODX or the Wavetable synth, though the box was the selected output: ' + J(a.lights));
  ok(a.display && a.display.connected && /LUMI/.test(a.display.name), 'LUMI Display found the LUMI by its name: ' + J(a.display && a.display.name));

  console.log('# the LUMI plays the MODX from every page; soundLAB stays quiet for those keys');
  const b = await page.evaluate(async () => {
    const o = { page0: App.active, before: SLDeckModx.keyParts() };
    o.first = await __key(60);
    for (let i = 0; i < 80 && !(SLDeckModx.state().perf && !SLDeckModx.state().reading); i++) await __wait(100);
    o.read = !!SLDeckModx.state().perf; o.parts = SLDeckModx.keyParts(); o.name = SLDeckModx.state().perf && SLDeckModx.state().perf.name;
    o.pages = {};
    for (const p of ['quiz', 'piano', 'fretboard', 'songs', 'vocal', 'helix', 'modxwave', 'deck', 'liveset', 'midihub']) { App.switchTo(p); await __wait(120); o.pages[p] = await __key(62); o.pages[p].at = App.active; }
    App.switchTo('quiz'); await __wait(100);
    return o;
  });
  ok(b.page0 === 'quiz' && b.before === 'all' && J(b.first.o3) === J(fanOf([1, 2, 3, 4, 5, 6, 7, 8], 60)) && b.first.quiet === 'true',
    'on Exercises, before the MODX is read: a LUMI key goes to channels 1-8 of MIDIOUT3 and soundLAB keeps quiet: ' + J([b.before, b.first.o3.length, b.first.quiet]));
  ok(b.read && Array.isArray(b.parts) && b.parts.length > 0, 'that key started the MODX read from a practice page (through the box): “' + b.name + '”, keyboard Parts ' + J(b.parts));
  const want = b.read ? J(fanOf(b.parts, 62)) : '';
  const bad = Object.keys(b.pages).filter(p => b.pages[p].at !== p || J(b.pages[p].o3) !== want || b.pages[p].quiet !== 'true' || b.pages[p].om.length || b.pages[p].o1.length || b.pages[p].o2.length);
  ok(bad.length === 0, 'the same on every page (Exercises, Piano, Neck, Songs, Voice, Helix, MODX Wave, Synth, Live sets, MIDI): once per keyboard Part, to MIDIOUT3 only, soundLAB quiet' + (bad.length ? ' — NOT on ' + J(bad.map(p => [p, b.pages[p]])) : ''));

  console.log('# one key, one sound: on the two drum pages the keys are pads');
  const drums = await page.evaluate(async () => {
    const o = {}, hits = []; let starts = 0;
    // everything soundLAB itself starts to sound: a sample or an oscillator
    [AudioBufferSourceNode, OscillatorNode].forEach(C => { const was = C.prototype.start; C.prototype.start = function () { starts++; return was.apply(this, arguments); }; });
    App.on('bp:hit', d => { if (d.src === 'live') hits.push(d.pad); });
    const key = async n => { hits.length = 0; starts = 0; const k = await __key(n); await __wait(40); return { synth: k.o3.length, pads: hits.length, own: starts }; };
    const seg = () => { const e = __q('#bp-lumiseg'); return !e || !e.getClientRects().length ? null : [...e.querySelectorAll('button')].map(b => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')).join(' '); };
    const row = () => !!(__q('#bp-zonerow') && __q('#bp-zonerow').getClientRects().length);
    App.switchTo('beatpad'); for (let i = 0; i < 60 && !(await key(60)).pads; i++) await __wait(100);
    o.white = await key(60); o.black = await key(61); o.seg = seg(); o.row = row();
    // soundLAB out of sight (another program in front): the pads do not listen then, so the keys are the synth's
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); await __wait(40);
    o.hidden = await key(60); delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); await __wait(80); o.again = await key(60);
    const s = __q('#bp-lumiseg [data-lumi="synth"]'); if (s) { s.click(); await __wait(80); }
    o.synth = await key(60); o.synthBlack = await key(61); o.segSynth = seg(); o.rowSynth = row(); o.kept = App.store.get('bp.set', {}).lumi;
    // the synth is gone for the LUMI (My gear: soundLAB): there is nothing to choose, its keys are pads
    App.rig.keys('app'); await __wait(80); o.app = await key(60); o.appBlack = await key(61); o.segApp = seg(); o.rowApp = row();
    App.rig.keys('synth'); await __wait(80);
    const p = __q('#bp-lumiseg [data-lumi="pads"]'); if (p) { p.click(); await __wait(80); } o.back = await key(60);
    // the drum pads under Keys
    App.switchTo('pads'); await __wait(150); o.drum = await key(48); App.switchTo('quiz'); await __wait(100); o.quiz = await key(60);
    // a key that is down on the synth when the page changes is let go there
    __clear(); await __play([0x90, 64, 90]); App.switchTo('beatpad'); await __wait(150); await __play([0x80, 64, 0]); o.held = [__got('o3').filter(b => /^14[4-9]|^15/.test(b)).length, __got('o3').filter(b => /^1(2[89]|3\d|4[0-3]) 64/.test(b)).length];
    App.switchTo('quiz'); await __wait(100); return o;
  });
  const P2 = 2 * b.parts.length;
  ok(J(drums.white) === J({ synth: 0, pads: 1, own: 1 }) && J(drums.black) === J({ synth: 0, pads: 0, own: 0 }) && drums.row, 'Beat Pad: a white LUMI key is its pad and nothing else, a black one is silent: no piano, no synth: ' + J([drums.white, drums.black]));
  ok(J(drums.hidden) === J({ synth: P2, pads: 0, own: 0 }) && J(drums.again) === J({ synth: 0, pads: 1, own: 1 }), 'with another program in front the pads do not listen: the LUMI plays the synth then, never nothing: ' + J([drums.hidden, drums.again]));
  ok(drums.seg === 'Pads* Synth' && drums.segSynth === 'Pads Synth*' && !drums.rowSynth && drums.kept === 'synth' && J(drums.synth) === J({ synth: P2, pads: 0, own: 0 }) && drums.synthBlack.synth === P2, 'the switch beside “LUMI keys”: on Synth they play the synth as on every page, and the extra pads are away: ' + J([drums.seg, drums.segSynth, drums.synth]));
  ok(drums.segApp === null && drums.rowApp && J(drums.app) === J({ synth: 0, pads: 1, own: 1 }) && drums.appBlack.own === 0, 'where the LUMI plays soundLAB there is nothing to choose: its keys are pads, still without the piano: ' + J([drums.app, drums.appBlack]));
  ok(drums.back.synth === 0 && drums.back.pads === 1 && drums.drum.synth === 0 && drums.drum.own >= 1, 'back on Pads; the drum pads under Keys: a key is its pad, not the synth too: ' + J([drums.back, drums.drum]));
  ok(drums.quiz.synth === P2 && drums.held[0] === b.parts.length && drums.held[1] === b.parts.length, 'every other page plays the synth again, and a key held while the page changes is let go on the synth: ' + J([drums.quiz.synth, drums.held]));

  console.log('# the one switch: soundLAB | Synth | Both');
  const c = await page.evaluate(async () => {
    const o = {};
    App.switchTo('rig'); await __wait(120);
    o.sheet = App.sheet; o.rows = [...document.querySelectorAll('#panel-rig .rig-row b:first-child')].map(x => x.textContent);
    o.synthRow = (__q('#panel-rig .rig-row:nth-of-type(2) .rig-what span') || {}).textContent;
    o.active = (__q('#panel-rig [data-rigkeys].active') || {}).dataset.rigkeys;
    o.hint = __q('#panel-rig .rig-hint').textContent;
    __q('#panel-rig [data-rigkeys="app"]').click(); await __wait(60);
    o.app = await __key(64); o.appStore = [App.store.get('rig.keys'), App.store.get('midihub.lumiPlays')]; o.appHint = __q('#panel-rig .rig-hint').textContent;
    __q('#panel-rig [data-rigkeys="both"]').click(); await __wait(60);
    o.both = await __key(64);
    __q('#panel-rig [data-rigkeys="synth"]').click(); await __wait(60);
    o.synth = await __key(64);
    o.hubSel = __q('#mh-keys').value; o.deckBtn = (__q('#dx-lumibtn') || {}).textContent;
    // the same choice from the MIDI page
    const sel = __q('#mh-keys'); sel.value = 'app'; sel.dispatchEvent(new Event('change')); await __wait(60);
    o.fromHub = [App.rig.keys(), (__q('#panel-rig [data-rigkeys].active') || {}).dataset.rigkeys];
    App.rig.keys('synth');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await __wait(80);
    o.closed = App.sheet;
    return o;
  });
  ok(c.sheet === 'rig' && c.rows.slice(0, 2).join() === 'LUMI,Synth' && /MODX8\+/.test(c.synthRow) && /MIDIOUT3/.test(c.synthRow) && /MIDIIN2/.test(c.synthRow), 'My gear lists the LUMI and the synth with its ports: ' + J([c.rows, c.synthRow]));
  ok(c.active === 'synth' && /plays the synth on every page/.test(c.hint), 'it shows what the LUMI plays, in plain words: ' + c.hint);
  ok(c.app.o3.length === 0 && c.app.quiet === 'false' && J(c.appStore) === J(['app', false]) && /Nothing goes to the synth/.test(c.appHint), 'soundLAB: nothing goes to the synth, soundLAB sounds the key: ' + J([c.app.o3, c.app.quiet, c.appStore]));
  ok(c.both.o3.length === 2 * b.parts.length && c.both.quiet === 'false', 'Both: the synth gets the key and soundLAB sounds it too: ' + J([c.both.o3.length, c.both.quiet]));
  ok(c.synth.o3.length === 2 * b.parts.length && c.synth.quiet === 'true' && c.hubSel === 'synth' && /On/.test(c.deckBtn || ''), 'Synth again; the MIDI page\u2019s picker and the Synth page\u2019s button say the same: ' + J([c.hubSel, c.deckBtn]));
  ok(J(c.fromHub) === J(['app', 'app']) && !c.closed, 'changed on the MIDI page, My gear follows (one setting); Esc closes the sheet');

  console.log('# My gear stays still: a look in the background rebuilds nothing under the finger');
  const g0 = await page.evaluate(async () => {
    App.switchTo('rig'); await __wait(150);
    await App.rig.settled();
    const sel = __q('#rig-out'), btn = __q('#rig-find'); btn.focus();
    await App.rig.probe({ only: 'MIDIOUT3 (U6MIDI Pro)' });   // what a played LUMI key starts when the synth was not heard for a while
    await __wait(80);
    const o = { same: __q('#rig-out') === sel && __q('#rig-find') === btn, focus: document.activeElement === btn, label: btn.textContent };
    // a change that does show: rebuilt, and the control that was pressed keeps the keyboard focus
    const both = __q('#panel-rig [data-rigkeys="both"]'); both.focus(); both.click(); await __wait(60);
    o.rebuilt = __q('#rig-out') !== sel; o.focusAfter = document.activeElement === __q('#panel-rig [data-rigkeys="both"]'); o.keys = App.rig.keys();
    App.rig.keys('synth'); App.closeSheet(); await __wait(80);
    return o;
  });
  ok(g0.same && g0.focus && g0.label === 'Find my gear', 'the synth is asked again in the background: the sheet\u2019s controls are the same nodes, the focus stays, no “Looking…”: ' + J(g0));
  ok(g0.rebuilt && g0.focusAfter && g0.keys === 'both', 'a real change repaints the sheet and the pressed control keeps the focus: ' + J([g0.rebuilt, g0.focusAfter, g0.keys]));

  console.log('# My gear says what can keep a key silent, and puts it right there');
  const hu = await page.evaluate(async () => {
    const o = {};
    const lines = () => [...document.querySelectorAll('#panel-rig .rig-hush p')].map(p => ({ t: p.querySelector('span').textContent, fix: p.querySelector('[data-rigfix]').dataset.rigfix, btn: p.querySelector('[data-rigfix]').textContent }));
    const said = () => (__q('#panel-rig .rig-note') || {}).textContent || '';
    App.switchTo('rig'); await __wait(150);
    o.none = [lines().length, !!__q('#panel-rig .rig-hush')];
    // 1. Scale Lock (switched on in the key menu) shows up here while the sheet is open
    App.scaleLock.set(true); await __wait(80);
    o.lock = lines(); o.keyChip = __q('#ctx-key').textContent;
    __q('#panel-rig [data-rigfix="lock"]').click(); await __wait(80);
    o.lockOff = [App.scaleLock.on, lines().length, said()];
    // 2. "soundLAB plays my keys: Never". With the LUMI on the synth soundLAB is quiet for those keys anyway: no line
    App.midi.setVoice('off'); await __wait(80);
    o.voiceSynth = lines().length;
    App.rig.keys('both'); await __wait(80);
    o.voice = lines();
    __q('#panel-rig [data-rigfix="voice"]').click(); await __wait(80);
    o.voiceOn = [App.midi.voice, lines().length, said()];
    App.rig.keys('synth'); await __wait(60);
    // 3. the lowest key as a button
    App.remote.setDoubleTap(true); await __wait(80);
    o.dbl = lines();
    __q('#panel-rig [data-rigfix="dbl"]').click(); await __wait(80);
    o.dblOff = [App.store.get('remote.dbl'), lines().length, said()];
    // two at once: two lines, each with its own button
    App.scaleLock.set(true); App.remote.setDoubleTap(true); await __wait(80);
    o.two = lines().map(x => x.fix);
    App.scaleLock.set(false); App.remote.setDoubleTap(false); await __wait(80);
    o.end = [lines().length, !!__q('#panel-rig .rig-hush'), App.rig.keys()];
    App.closeSheet(); await __wait(60);
    return o;
  });
  ok(hu.none[0] === 0 && !hu.none[1], 'nothing in the way: no line');
  ok(hu.lock.length === 1 && hu.lock[0].fix === 'lock' && /Scale Lock is on/.test(hu.lock[0].t) && hu.lock[0].t.includes(hu.keyChip) && hu.lock[0].btn === 'Turn off', 'Scale Lock on: one line that names the key, with Turn off: ' + J(hu.lock));
  ok(hu.lockOff[0] === false && hu.lockOff[1] === 0 && /every key sounds/.test(hu.lockOff[2]), 'Turn off switches Scale Lock off, the line goes and the sheet says so: ' + J(hu.lockOff));
  ok(hu.voiceSynth === 0 && hu.voice.length === 1 && hu.voice[0].fix === 'voice' && /switched off/.test(hu.voice[0].t) && hu.voice[0].btn === 'Turn on', 'soundLAB\u2019s own sound on Never: a line once the LUMI should sound in soundLAB (none while it plays the synth alone): ' + J([hu.voiceSynth, hu.voice]));
  ok(hu.voiceOn[0] === 'auto' && hu.voiceOn[1] === 0 && /plays your keys again/.test(hu.voiceOn[2]), 'Turn on puts it back on Auto and the line goes: ' + J(hu.voiceOn));
  ok(hu.dbl.length === 1 && hu.dbl[0].fix === 'dbl' && /lowest key is a button/.test(hu.dbl[0].t) && hu.dbl[0].btn === 'Turn off', 'the lowest-key double-tap: a line that says the key plays no note: ' + J(hu.dbl));
  ok(hu.dblOff[0] === false && hu.dblOff[1] === 0 && /normal key again/.test(hu.dblOff[2]), 'Turn off makes it a normal key and the line goes: ' + J(hu.dblOff));
  ok(J(hu.two) === J(['lock', 'dbl']) && hu.end[0] === 0 && !hu.end[1] && hu.end[2] === 'synth', 'two things in the way = two lines, each with its own button; all clear again after');

  console.log('# the top-bar button says where the keys go, in words, on a wide screen only');
  const words = () => page.evaluate(() => { const w = __q('#rig-btn .rig-words'); return { t: w ? w.textContent : null, shown: !!w && getComputedStyle(w).display !== 'none' && w.offsetWidth > 0 }; });
  const w1280 = await words();
  await page.setViewportSize({ width: 1440, height: 900 });
  const wSynth = await words();
  await page.evaluate(async () => { App.rig.keys('app'); await __wait(60); });
  const wApp = await words();
  await page.evaluate(async () => { App.rig.keys('both'); await __wait(60); });
  const wBoth = await words();
  const wOff = await page.evaluate(async () => {
    App.rig.keys('synth'); App.rig.tune({ win: 120, stale: 150, again: 100, retry: 300 });
    __modxOn = false; await __wait(200);
    await __key(60); await __wait(180); await __key(60); await __wait(180);   // asked twice, no answer = off
    const w = __q('#rig-btn .rig-words'), o = { off: App.rig.off('MIDIOUT3 (U6MIDI Pro)'), t: w.textContent, shown: getComputedStyle(w).display !== 'none' && w.offsetWidth > 0, fits: w.scrollWidth <= w.clientWidth + 1 };
    __modxOn = true; App.rig.tune({ win: 380, stale: 15000, again: 2000, retry: 20000 });
    await App.rig.probe({ only: 'MIDIOUT3 (U6MIDI Pro)' }); await __wait(60);
    o.back = w.textContent;
    return o;
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  ok(w1280.t === 'LUMI plays MODX8+' && !w1280.shown, 'under 1400 px the button is the cable icon alone (the words are in its tooltip): ' + J(w1280));
  ok(wSynth.shown && wSynth.t === 'LUMI plays MODX8+', 'from 1400 px: “LUMI plays MODX8+”: ' + J(wSynth));
  ok(wApp.shown && wApp.t === 'LUMI plays soundLAB' && wBoth.shown && wBoth.t === 'LUMI plays both', 'the switch changes the words: ' + J([wApp.t, wBoth.t]));
  ok(wOff.off && wOff.shown && wOff.t === 'MODX8+ not answering' && wOff.fits && wOff.back === 'LUMI plays MODX8+', 'the synth switched off: “MODX8+ not answering”, and back when it answers: ' + J(wOff));
  const wctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await wctx.addInitScript(rigScript, { syx: SYX, seed: {}, wanted: false });
  const wFresh = await open(browser, { ctx: wctx, wanted: false });
  const wNone = await wFresh.page.evaluate(async () => { await __wait(300); const w = __q('#rig-btn .rig-words'); return { t: w ? w.textContent : null, shown: !!w && getComputedStyle(w).display !== 'none' && w.offsetWidth > 0, asks: __asks }; });
  ok(wNone.shown && wNone.t === 'Connect gear' && wNone.asks === 0, 'before Connect it says “Connect gear” (and still asks for nothing): ' + J(wNone));
  ok(wFresh.errs.length === 0, 'no page errors: ' + wFresh.errs.join(' | '));
  await wctx.close();

  console.log('# the ways in: Settings\u2019 button, the sheet\u2019s own help tour, the welcome tour');
  const ways = await page.evaluate(async () => {
    const o = {};
    App.switchTo('settings'); await __wait(120);
    const sb = __q('#set-open-rig'); o.btn = sb ? sb.textContent : null; o.card = sb ? (sb.closest('.card').querySelector('h2') || {}).textContent : null;
    sb.click(); await __wait(150);
    o.sheet = App.sheet;
    // the ? in the sheet's head starts the My gear tour; every step points at something that is on the sheet
    __q('#sheet-rig [data-sheet-help]').click(); await __wait(150);
    o.tour = Help.isOpen(); o.title = (__q('#hp-ov .hp-t') || {}).textContent; o.count = (__q('#hp-ov .muted.small') || {}).textContent;
    o.steps = Help.TOURS.rig.length; o.missing = Help.TOURS.rig.filter(st => st.sel && !__q('#sheet-rig ' + st.sel)).map(st => st.sel);
    o.titles = [];
    for (let i = 0; i < 8 && Help.isOpen(); i++) { o.titles.push(__q('#hp-ov .hp-t').textContent); __q('#hp-next').click(); await __wait(60); }
    o.closed = !Help.isOpen();
    App.closeSheet(); App.switchTo('quiz'); await __wait(60);
    return o;
  });
  ok(ways.btn === 'Open My gear' && /MIDI keyboard/.test(ways.card || '') && ways.sheet === 'rig', 'Settings \u203a MIDI keyboard has “Open My gear”, and it opens the sheet: ' + J([ways.btn, ways.card, ways.sheet]));
  ok(ways.tour && ways.title === 'My gear' && /^1 of 5$/.test(ways.count || '') && ways.steps === 5 && ways.missing.length === 0, 'the ? on the sheet starts the My gear tour; each step points at a part of the sheet: ' + J([ways.title, ways.count, ways.missing]));
  ok(J(ways.titles) === J(['My gear', 'Where the LUMI plays', 'Synth plays through', 'Find my gear', 'One tempo for the gear']) && ways.closed, 'five steps in plain words (the last one: the Tempo block), Done closes it: ' + J(ways.titles));
  // a first start (nothing stored): the welcome tour introduces the cable button
  const fctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await fctx.addInitScript(() => { window.__rawIdentity = true; localStorage.setItem('guitarlab.qz.landed', 'true'); });
  const fpage = await fctx.newPage(), ferrs = [];
  fpage.on('pageerror', e => ferrs.push(e.message));
  await fpage.goto(env.URL);
  await fpage.waitForFunction(() => window.Help && Help.isOpen(), null, { timeout: 8000 });
  const wel = await fpage.evaluate(async () => {
    const wait = ms => new Promise(r => setTimeout(r, ms)), o = { titles: [] };
    for (let i = 0; i < 10 && Help.isOpen(); i++) {
      const t = document.querySelector('#hp-ov .hp-t').textContent; o.titles.push(t);
      if (t === 'My gear') {
        const ring = document.querySelector('#hp-ov .hp-ring').getBoundingClientRect(), b = document.getElementById('rig-btn').getBoundingClientRect();
        o.onButton = ring.width > 0 && ring.left <= b.left + 1 && ring.right >= b.right - 1 && ring.top <= b.top + 1 && ring.bottom >= b.bottom - 1;
        o.words = document.querySelector('#hp-ov .hp-x').textContent;
      }
      document.getElementById('hp-next').click(); await wait(80);
    }
    o.seen = App.store.get('help.seen'); o.asked = !!App.midi.ready;
    return o;
  });
  ok(wel.titles[0] === 'Welcome to soundLAB' && wel.titles.includes('My gear') && wel.titles.indexOf('My gear') < wel.titles.indexOf('The metronome'), 'a first start: the welcome tour has a My gear step, before the metronome: ' + J(wel.titles));
  ok(wel.onButton && /connects your keyboards, synth and Helix once/.test(wel.words || '') && /where your LUMI plays/.test(wel.words || ''), 'it rings the cable button and says what it is for');
  ok(wel.seen === true && !wel.asked && ferrs.length === 0, 'the tour shows once, and connects nothing by itself' + (ferrs.length ? ': ' + ferrs.join(' | ') : ''));
  await fctx.close();

  console.log('# the MODX\u2019s own keys: not doubled by soundLAB, not sent back by Thru');
  const d = await page.evaluate(async () => {
    const o = {}, mutes = []; App.on('midi:note', e => { if (e.on && /MIDIIN2/.test(e.port || '')) mutes.push(!!e.mute); });
    __clear(); __in('i2', [0x90, 60, 90]); __in('i2', [0x80, 60, 0]); await __wait(60);
    o.noThru = __got('o3'); o.quiet = mutes.join(); o.voice = App.midi.voice;
    SLMidiHub.api.set('thru', true); await __wait(40);
    __clear(); __in('i2', [0x90, 62, 90]); __in('i2', [0x80, 62, 0]); await __wait(60);
    o.thruOwn = __got('o3');
    // another keyboard on the box (IN 1) does pass, and soundLAB keeps quiet for it
    const m2 = []; const fn = e => { if (e.on) m2.push(!!e.mute); }; App.on('midi:note', fn);
    __clear(); __in('i1', [0x90, 64, 90]); __in('i1', [0x80, 64, 0]); await __wait(60);
    o.thruOther = __got('o3'); o.otherQuiet = m2.join();
    // and a LUMI key still goes once per Part, not once more through Thru
    o.lumi = (await __key(65)).o3.length;
    SLMidiHub.api.set('thru', false); await __wait(40);
    return o;
  });
  ok(d.noThru.length === 0 && d.quiet === 'true', 'a key played on the MODX itself (it arrives on MIDIIN2): soundLAB\u2019s piano stays quiet, the MODX is not played a second time: ' + J([d.noThru, d.quiet, d.voice]));
  ok(d.thruOwn.length === 0, 'with Thru on, the MODX\u2019s own keys are still not sent back to it (no doubled notes): ' + J(d.thruOwn));
  ok(J(d.thruOther) === J(['144 64 90', '128 64 0']) && d.otherQuiet === 'true' && d.lumi === 2 * b.parts.length, 'another keyboard passes Thru once (soundLAB quiet for it), the LUMI still plays each Part once: ' + J([d.thruOther, d.otherQuiet, d.lumi]));

  console.log('# a held key survives a window that loses focus; All notes off stops it');
  const e = await page.evaluate(async () => {
    const o = {}, offs = () => (__by.o3 || []).filter(x => (x[0] & 0xF0) === 0x80 || ((x[0] & 0xF0) === 0x90 && x[2] === 0) || ((x[0] & 0xF0) === 0xB0 && [120, 123].includes(x[1]))).length;
    __clear(); await __play([0x90, 67, 90]);
    o.down = __got('o3').length;
    window.dispatchEvent(new Event('blur')); await __wait(60);
    o.afterBlur = offs();
    App.switchTo('midihub'); await __wait(80); App.switchTo('quiz'); await __wait(80);
    o.afterPages = offs();
    App.switchTo('rig'); await __wait(80);
    __q('#rig-panic').click(); await __wait(80);
    o.afterPanic = offs(); o.note = (__q('#panel-rig .rig-note') || {}).textContent;
    __clear(); await __play([0x80, 67, 0]);
    App.switchTo('quiz'); await __wait(60);
    return o;
  });
  ok(e.down > 0 && e.afterBlur === 0 && e.afterPages === 0, 'a LUMI key held on the synth keeps sounding when the window loses focus or the page changes: ' + J(e));
  ok(e.afterPanic >= 16 && /All notes off/.test(e.note || ''), 'All notes off (My gear) stops it on every channel: ' + e.afterPanic);

  console.log('# the synth is switched off: the LUMI plays soundLAB by itself, and goes back when it answers');
  const f = await page.evaluate(async () => {
    const o = {};
    await App.rig.settled();                               // (the keyboard that spoke on another input a moment ago was asked who it is)
    App.rig.tune({ win: 120, stale: 150, again: 100, retry: 300 });
    __modxOn = false; await __wait(200);
    o.k1 = await __key(60); await __wait(180);            // asked again: no answer (1)
    o.alive1 = App.rig.alive('MIDIOUT3 (U6MIDI Pro)');
    o.k2 = await __key(60); await __wait(180);            // asked once more: no answer (2) = off
    o.off = App.rig.off('MIDIOUT3 (U6MIDI Pro)'); o.st = App.rig.status(); o.chip = __q('#rig-btn').className; o.title = __q('#rig-btn').title;
    o.k3 = await __key(60);
    App.switchTo('rig'); await __wait(200);
    o.row = (__q('#panel-rig .rig-row:nth-of-type(2) .rig-what span') || {}).textContent; o.hint = __q('#panel-rig .rig-hint').textContent;
    o.rec = !!App.rig.found('MIDIOUT3 (U6MIDI Pro)'); o.out = SLMidiHub.api.outInfo();
    App.switchTo('quiz'); await __wait(60);
    __modxOn = true; await __wait(320);
    o.k4 = await __key(60); await __wait(200);            // the question goes out with this key; the answer brings it back
    o.back = App.rig.alive('MIDIOUT3 (U6MIDI Pro)');
    o.k5 = await __key(60);
    // its own keys say it is on, too
    __modxOn = false; await __wait(200); await __key(60); await __wait(180); await __key(60); await __wait(180);
    o.offAgain = App.rig.off('MIDIOUT3 (U6MIDI Pro)');
    __in('i2', [0x90, 50, 80]); __in('i2', [0x80, 50, 0]); await __wait(30);
    o.heard = App.rig.alive('MIDIOUT3 (U6MIDI Pro)');
    __modxOn = true; App.rig.tune({ win: 380, stale: 15000, again: 2000, retry: 20000 });
    await App.rig.probe({ only: 'MIDIOUT3 (U6MIDI Pro)' });
    return o;
  });
  ok(f.alive1 && f.k1.o3.length > 0 && f.k2.o3.length > 0, 'one question without an answer changes nothing (a slow answer must not move the LUMI off the synth in the middle of a song)');
  ok(f.off && !f.st.toSynth && f.st.synth.off && /rig-warn/.test(f.chip) && /not answering/.test(f.title), 'two in a row: the MODX counts as off, the top-bar button turns amber: ' + J([f.chip, f.title]));
  ok(f.k3.o3.length === 0 && f.k3.quiet === 'false', 'the LUMI then plays soundLAB by itself: never a silent LUMI: ' + J([f.k3.o3, f.k3.quiet]));
  ok(/not answering/.test(f.row) && /plays soundLAB until it is back/.test(f.hint) && f.rec && f.out.name === OUT3, 'My gear says so in plain words and keeps the MODX on MIDIOUT3: ' + J([f.row, f.hint]));
  ok(f.back && f.k5.o3.length === 2 * b.parts.length && f.k5.quiet === 'true', 'switched on again: the next key finds it, and the LUMI plays the MODX again: ' + J([f.back, f.k5.o3.length, f.k5.quiet]));
  ok(f.offAgain && f.heard, 'a key played on the MODX itself also says it is on');

  console.log('# Windows gives the ports new ids: the Synth out follows the NAME, never another device');
  const g = await page.evaluate(async () => {
    const o = {}, A = __access;
    __q('#rig-btn').click(); await __wait(120);
    o.opts = [...document.querySelectorAll('#rig-out option')].map(x => x.textContent);
    const sel = __q('#rig-out'); sel.value = 'o3'; sel.dispatchEvent(new Event('change', { bubbles: true })); await __wait(80);
    o.picked = SLMidiHub.api.outInfo(); o.saved = [App.store.get('midihub.outId'), App.store.get('midihub.outName')];
    App.switchTo('quiz'); await __wait(60);
    // the box's ports come back in another order: OUT 2 now sits on the id OUT 3 had
    const o2 = A.outputs.get('o2'), o3 = A.outputs.get('o3');
    A.outputs.delete('o2'); A.outputs.delete('o3');
    o2.id = 'o3'; o3.id = 'o9'; A.outputs.set('o3', o2); A.outputs.set('o9', o3);
    A.onstatechange(); await __wait(120);
    o.moved = SLMidiHub.api.outInfo(); o.saved2 = [App.store.get('midihub.outId'), App.store.get('midihub.outName')];
    __clear(); await __play([0x90, 60, 90]); await __play([0x80, 60, 0]);
    o.toRight = (__by.o3 || []).filter(x => x[0] >= 0x80 && x[0] < 0xF0).length;   // both objects record under their first id: 'o3' = the real OUT 3
    o.toWrong = (__by.o2 || []).filter(x => x[0] >= 0x80 && x[0] < 0xF0).length;
    // the box is unplugged: no synth, and no other port takes its place
    ['o1', 'o3', 'o9'].forEach(k => A.outputs.delete(k)); ['i1', 'i2', 'i3'].forEach(k => A.inputs.delete(k));
    A.onstatechange(); await __wait(150);
    o.gone = SLMidiHub.api.outInfo(); o.goneKey = await __key(60);
    o.status = __q('#mh-status').textContent;
    return o;
  });
  ok(g.opts[0] === 'Find it for me' && g.opts.some(t => /MODX8\+ \(MIDIOUT3/.test(t)) && !g.opts.some(t => /LUMI/.test(t)), 'My gear offers “Find it for me” and the ports (the MODX by its name, never the LUMI): ' + J(g.opts));
  ok(g.picked.picked && g.picked.name === OUT3 && J(g.saved) === J(['o3', OUT3]), 'picked by hand: saved with its NAME: ' + J(g.saved));
  ok(g.moved.name === OUT3 && g.moved.id === 'o9' && J(g.saved2) === J(['o9', OUT3]) && g.toRight > 0 && g.toWrong === 0, 'new ids: the Synth out is still MIDIOUT3 (its new id is saved), the key went there and not to the port that took the old id: ' + J([g.moved.id, g.toRight, g.toWrong]));
  ok(g.gone.none && g.gone.missing === OUT3 && g.goneKey.om.length === 0 && g.goneKey.quiet === 'false' && /MIDIOUT3 \(U6MIDI Pro\) is not connected/.test(g.status),
    'the box unplugged: no synth (it is named as not connected), nothing is sent to another port, the LUMI plays soundLAB: ' + J([g.gone.missing, g.goneKey.om, g.goneKey.quiet]));
  ok(errs.length === 0, 'no page errors: ' + errs.join(' | '));
  await ctx.close();

  console.log('# one window drives the gear; the window that is used takes it');
  let w1 = await open(browser, {});
  const p1 = w1.page;
  const w2 = await open(browser, { ctx: w1.ctx });
  const p2 = w2.page;
  const two = await p2.evaluate(async () => {
    await __wait(1700);
    const st = App.rig.status();
    const k = await __key(60);
    App.switchTo('rig'); await __wait(100);
    return { owner: App.rig.owner, st: { owner: st.owner, toSynth: st.toSynth }, chip: __q('#rig-btn').className, key: k, lights: __notes('ol'), asked: __asked(),
      banner: (__q('#panel-rig .rig-other b') || {}).textContent, take: !!__q('#rig-take') };
  });
  const one = await p1.evaluate(async () => { const k = await __key(60); return { owner: App.rig.owner, key: k }; });
  ok(one.owner === true && one.key.o3.length > 0 && two.owner === false, 'the first window drives the gear, a second one does not');
  ok(two.key.o3.length === 0 && two.key.quiet === 'true' && two.lights === 0 && two.asked.length === 0, 'the second window passes no keys on, sounds no MIDI keys, lights nothing and asks nothing: ' + J([two.key, two.lights, two.asked]));
  ok(/rig-warn/.test(two.chip) && /Another soundLAB window/.test(two.banner || '') && two.take, 'it says so, with a “Use this window” button: ' + J([two.chip, two.banner]));
  await p2.bringToFront();
  await p2.click('#rig-take');
  await p2.waitForFunction(() => App.rig.owner === true);
  await p1.waitForFunction(() => App.rig.owner === false);
  // (it lights the LUMI a moment after the other window let go; a LUMI whose painter does not answer gets note lights 1.5 s later)
  const took = await p2.evaluate(async () => { await __wait(2600); const lights = __notes('ol'); App.switchTo('quiz'); const k = await __key(60); return { key: k, lights }; });
  const lost = await p1.evaluate(async () => { const k = await __key(60); return { key: k, owner: App.rig.owner }; });
  ok(took.key.o3.length > 0 && took.key.quiet === 'true' && took.lights > 0, 'pressed: this window drives the gear now (keys go to the synth, it lights the LUMI): ' + J([took.key.o3.length, took.lights]));
  ok(lost.owner === false && lost.key.o3.length === 0, 'and the first window let go');
  await p1.bringToFront();
  await p1.mouse.click(400, 300);                         // just using the other window takes it back
  await p1.waitForFunction(() => App.rig.owner === true);
  ok(true, 'a tap in the other window takes the gear back, without a button');
  await p1.close();
  await p2.waitForFunction(() => App.rig.owner === true, null, { timeout: 5000 });
  ok(true, 'closing the driving window hands the gear to the one left');
  ok(w1.errs.length === 0 && w2.errs.length === 0, 'no page errors in either window: ' + w1.errs.concat(w2.errs).join(' | '));
  await w1.ctx.close();

  console.log('# nothing before Connect; the one Connect button; the lowest-key double-tap starts off once');
  const w3 = await open(browser, { wanted: false, seed: { 'remote.dbl': true } });
  const n = await w3.page.evaluate(async () => {
    await __wait(900);
    const o = { asks: __asks, sent: Object.keys(__by).length, chip: __q('#rig-btn').className, dbl: App.store.get('remote.dbl'), mark: App.store.get('remote.dbl3') };
    __q('#rig-btn').click(); await __wait(120);
    o.sheet = App.sheet; o.btn = (__q('#rig-connect') || {}).textContent; o.say = (__q('#panel-rig .rig-say') || {}).textContent;
    __q('#rig-connect').click();
    for (let i = 0; i < 40 && !App.midi.ready; i++) await __wait(50);
    await App.rig.settled(); await __wait(100);
    o.ready = App.midi.ready; o.asks2 = __asks; o.rows = [...document.querySelectorAll('#panel-rig .rig-row b:first-child')].map(x => x.textContent);
    o.found = App.rig.status().synth.label;
    // the lowest LUMI key plays like every other key (the shortcut that made it silent is off)
    const lo = App.midi.range().lo;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await __wait(80);
    o.lowest = await __key(lo);
    o.box = (function () { App.switchTo('settings'); const el = __q('#rm-dbl'); return el ? { checked: el.checked, text: el.closest('label').textContent } : null; })();
    return o;
  });
  ok(n.asks === 0 && n.sent === 0 && /rig-off/.test(n.chip), 'before Connect: MIDI is not asked for and nothing is sent');
  ok(n.sheet === 'rig' && /Connect my gear/.test(n.btn || '') && /One button connects everything/.test(n.say || ''), 'My gear shows the one Connect button: ' + J([n.btn, n.say]));
  ok(n.ready && n.asks2 === 1 && n.rows.slice(0, 2).join() === 'LUMI,Synth' && n.found === 'MODX8+', 'one press: the LUMI and the MODX8+ are there: ' + J([n.rows, n.found]));
  ok(n.dbl === false && n.mark === true && n.lowest.o3.length > 0, 'the lowest-key double-tap was on: it starts switched off once, and the lowest LUMI key plays: ' + J([n.dbl, n.mark, n.lowest.o3.length]));
  ok(n.box && n.box.checked === false && /makes no sound/.test(n.box.text), 'Settings still offers it, and says the key is silent while it is on');
  // ticked again by hand, it stays on (the reset happens once)
  await w3.page.evaluate(() => { const el = __q('#rm-dbl'); el.checked = true; el.dispatchEvent(new Event('change', { bubbles: true })); });
  await w3.page.reload();
  await w3.page.waitForFunction(() => window.App && App.rig && App.midi && App.midi.ready);
  const again = await w3.page.evaluate(() => App.store.get('remote.dbl'));
  ok(again === true, 'switched on again by hand, it stays on after a reload');
  ok(w3.errs.length === 0, 'no page errors: ' + w3.errs.join(' | '));
  await w3.ctx.close();

  console.log('# My gear: the Tempo block, soundLAB\u2019s tempo to the synth and the Helix (3.0, js/clock.js; the engine itself: suite clock)');
  const c4 = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await c4.addInitScript(rigScript, { syx: SYX, seed: {}, wanted: true });
  await c4.addInitScript(() => { window.__rawClock = true; });      // tests/env.js: this block wants to see the ticks
  const w4 = await open(browser, { ctx: c4 });
  await w4.page.waitForFunction(() => App.clock && App.clock.on && App.rig.owner === true, null, { timeout: 8000 });
  const tp = await w4.page.evaluate(async () => {
    const f8 = id => (__by[id] || []).filter(b => b.length === 1 && b[0] === 0xF8).length;
    const rt = id => (__by[id] || []).filter(b => b.length === 1 && b[0] >= 0xF8).length;
    const rows = () => [...document.querySelectorAll('#panel-rig .rig-tempo .rig-trow')].map(r => ({ name: r.querySelector('b').textContent, say: r.querySelector('.rig-what span').textContent, sw: (r.querySelector('.rig-sw') || { getAttribute: () => null }).getAttribute('aria-checked') }));
    __clear(); await __wait(700);
    const o = { o3: f8('o3'), hx: f8('hx'), others: ['ol', 'o1', 'o2', 'om', 'gs'].map(rt), targets: App.clock.targets().map(t => t.kind + ':' + t.name) };
    __q('#rig-btn').click(); await __wait(150);
    o.lab = (__q('#panel-rig .rig-tempo .rig-lab') || {}).textContent; o.rows = rows();
    o.hints = [...document.querySelectorAll('#panel-rig .rig-tempo .rig-hint')].map(x => x.textContent);
    o.clash = !!__q('#panel-rig .rig-clash');
    const swEl = __q('#panel-rig .rig-sw[data-rigclock="synth"]'), box = swEl.getBoundingClientRect(), hit = getComputedStyle(swEl, '::before');
    o.tap = [Math.round(box.width + 2 * Math.abs(parseFloat(hit.left) || 0)), Math.round(box.height + 2 * Math.abs(parseFloat(hit.top) || 0))];
    o.role = swEl.getAttribute('role') + ':' + swEl.getAttribute('aria-label');
    swEl.click(); await __wait(200);
    o.off = rows(); o.store = App.store.get('rig.clock'); o.sheet = App.sheet;
    __clear(); await __wait(400);
    o.o3Off = f8('o3'); o.hxOff = f8('hx');
    __q('#panel-rig .rig-sw[data-rigclock="synth"]').click(); await __wait(300);
    o.back = rows(); o.o3Back = f8('o3');
    return o;
  });
  ok(J(tp.targets) === J(['synth:' + OUT3, 'helix:Helix Stadium XL']) && tp.o3 >= 10 && tp.hx >= 10, 'soundLAB\u2019s tempo goes to the synth that answered and to the Helix\u2019s own port, by itself: ' + J([tp.targets, tp.o3, tp.hx]));
  ok(tp.others.every(n => n === 0), 'never a tick to the LUMI, the other box ports, the unused MODX USB port or the Wavetable synth: ' + J(tp.others));
  ok(/Send soundLAB\u2019s tempo to/.test(tp.lab || '') && J(tp.rows.map(r => r.name + ':' + r.sw)) === J(['MODX8+:true', 'Helix:true']) && tp.rows.every(r => /Gets soundLAB\u2019s tempo: 120/.test(r.say)) && !tp.clash,
    'My gear has one switch per device, both on, no warning: ' + J(tp.rows));
  ok(tp.hints.some(h => /UTILITY > Tempo Settings > MIDI Sync = MIDI/.test(h)) && tp.hints.some(h => /Receive MIDI Clock/.test(h)), 'with the one setting each device needs to follow: ' + J(tp.hints));
  ok(/^switch:Send soundLAB\u2019s tempo to MODX8\+$/.test(tp.role) && tp.tap[0] >= 44 && tp.tap[1] >= 44, 'a real switch, big enough to tap: ' + J([tp.role, tp.tap]));
  ok(tp.off[0].sw === 'false' && tp.off[0].say === 'Off' && tp.store && tp.store.synth === false && tp.store.helix === true && tp.sheet === 'rig' && tp.o3Off === 0 && tp.hxOff >= 5,
    'switched off for the synth: its ticks stop, the Helix keeps its own, the sheet stays open: ' + J([tp.off[0], tp.o3Off, tp.hxOff]));
  ok(tp.back[0].sw === 'true' && tp.o3Back >= 3, 'and on again: ' + J([tp.back[0], tp.o3Back]));
  ok(w4.errs.length === 0, 'no page errors: ' + w4.errs.join(' | '));
  await c4.close();

  await browser.close();
  console.log(fails ? fails + ' FAILED' : checks + ' checks PASS');
  process.exitCode = fails ? 1 : 0;
})().catch(e => { console.error('FAIL (crash)', e.message); process.exit(1); });
