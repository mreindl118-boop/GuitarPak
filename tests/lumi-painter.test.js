// THE LUMI PAINTER (js/midi.js + js/lumi-blocks.js, docs/LUMI-PAINTER.md):
// exact per-key colors on a LUMI through ROLI's BLOCKS protocol, against a
// pretend LUMI (tests/fake-lumi.js: program + heap memory, acks, pings, the
// light program's answers, octave buttons). Covers: the painter starts on a
// LUMI with SysEx; its colors equal App.colors (the screen); guide now/next;
// the chord on Chords; page switches repaint (Fretboard, Jam's sounding
// chord); keys pressed on the LUMI flash white; the octave buttons move the
// window; brightness; Pads' own keys; the Gear pages' split zones per Part;
// a lease (LUMI practice) frame; LED scale off = dark; lights off / LUMI
// Display off / closing the page hand the LUMI back (endAPIMode); a LUMI that
// never answers or runs old firmware falls back to note messages; nothing but
// BLOCKS light traffic is sent (no save-as-default, factory reset, config or
// the old night-mode SysEx); BLOCKS answers never reach the raw MIDI tap; a
// non-LUMI keyboard still gets plain note-ons and no SysEx.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const env = require('./env');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }
const FAKE = fs.readFileSync(path.join(__dirname, 'fake-lumi.js'), 'utf8');

async function newPage(browser, o) {
  o = o || {};
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 } });
  await ctx.addInitScript({ content: FAKE });
  if (o.synth) await ctx.addInitScript({ path: require('path').join(__dirname, 'fake-modx.js') });
  await ctx.addInitScript((o) => {
    ['help.seen', 'help.done', 'qz.landed', 'midi.wanted'].forEach(k => localStorage.setItem('guitarlab.' + k, 'true'));
    for (const k in (o.seed || {})) localStorage.setItem('guitarlab.' + k, JSON.stringify(o.seed[k]));
    window.__sent = []; window.__raw = 0;
    const name = o.name || 'LUMI Keys BLOCK';
    const dev = window.__dev = new FakeLumi({ now: () => performance.now(), mute: !!o.mute, oldFirmware: !!o.oldFirmware });
    const inp = { id: 'in1', name, state: 'connected', onmidimessage: null };
    const out = { id: 'out1', name, state: 'connected', send: b => { const a = Array.from(b); a.at = performance.now(); window.__sent.push(a); if (!o.notLumi) dev.receive(Uint8Array.from(b)); } };
    const access = { inputs: new Map([['in1', inp]]), outputs: new Map([['out1', out]]), sysexEnabled: o.sysex !== false, onstatechange: null };
    if (o.synth) {                                            // a MODX beside it that says what its keys play (tests/fake-modx.js)
      const M = window.FakeModx.create({ name: 'One Part', parts: [{ name: 'Piano' }] }), min = { id: 'in2', name: 'MODX-1', state: 'connected', onmidimessage: null };
      window.__rawIdentity = true; window.__synth = [];
      access.inputs.set('in2', min);
      access.outputs.set('out2', { id: 'out2', name: 'MODX-1', state: 'connected', send: b => { window.__synth.push(Array.from(b)); M.take(Array.from(b)).forEach(a => setTimeout(() => min.onmidimessage && min.onmidimessage({ data: new Uint8Array(a) }), 1)); } });
    }
    navigator.requestMIDIAccess = () => Promise.resolve(access);
    const feed = d => { if (inp.onmidimessage) inp.onmidimessage({ data: d }); };
    window.__key = (n, on) => feed(new Uint8Array(on ? [0x90, n, 100] : [0x80, n, 0]));
    setInterval(() => { while (dev.queue.length) feed(dev.queue.shift()); dev.tick(); }, 4);
    // what the note path lit (velocity per key) and how many SysEx frames went out
    window.__litAll = () => { const l = {}; window.__sent.forEach(b => { if (b[0] === 0x90 && b[2]) l[b[1]] = b[2]; else if (b[0] === 0x80 || b[0] === 0x90) delete l[b[1]]; }); return l; };
    window.__lit = () => { const a = window.__litAll(), m = window.App && App.midi; if (!m || !m.range) return a; const r = m.range(), inWin = k => +k >= r.lo && +k <= r.hi; if (Array.isArray(a)) return a.filter(inWin); const o = {}; for (const k in a) if (inWin(k)) o[k] = a[k]; return o; }; // the LUMI's playing window: a LUMI lit by note messages gets every octave (2.4.2)
    window.__sysex = () => window.__sent.filter(b => b[0] === 0xf0).length;
    // the old benob LUMI settings SysEx (dev-id 0x37): night mode, scale mode, colors, brightness
    window.__config = () => window.__sent.filter(b => b[0] === 0xf0 && b[5] === 0x37).length;
    // the 24 keys the LUMI shows right now, and what the screen says they should be
    window.__keys = () => dev.keys();
    window.__want = (lo, inScale, bright) => Array.from({ length: 24 }, (_, i) => {
      const n = lo + i, b = (bright || 80) / 100;
      return inScale(n) ? SLLumiBlocks.led(parseInt(App.colors.forPitch(n).slice(1), 16), b, false) : 0;
    });
    window.__led = (hex, bright) => SLLumiBlocks.led(parseInt(hex.slice(1), 16), (bright || 80) / 100, false);
    window.__cmaj = n => [0, 2, 4, 5, 7, 9, 11].includes(((n % 12) + 12) % 12);
    window.same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    document.addEventListener('DOMContentLoaded', () => { if (window.App && App.on) App.on('midi:raw', d => { if (d.bytes[0] === 0xf0) window.__raw++; }); });
  }, o);
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(o.url || env.URL);
  await page.waitForFunction(() => window.App && App.midi && App.midi.ready && App.midi.hasOutput);
  await page.evaluate(() => {
    App.on('midi:raw', d => { if (d.bytes[0] === 0xf0) window.__raw++; });
    App.emit('fb:set', { source: 'test', root: 0, scale: 'major', mode: 1 });
    App.help.set(4);
  });
  return { ctx, page, errs };
}
const wait = ms => new Promise(r => setTimeout(r, ms));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

(async () => {
  const browser = await chromium.launch({ executablePath: env.CHROMIUM, args: ['--autoplay-policy=no-user-gesture-required'] });

  console.log('# a LUMI with SysEx: the painter takes over');
  let { ctx, page, errs } = await newPage(browser);
  await page.waitForFunction(() => App.midi.painter.state === 'on', null, { timeout: 15000 });
  await wait(200);
  let r = await page.evaluate(() => ({ p: App.midi.painter, keys: __keys(), want: __want(48, __cmaj), running: __dev.running(), starts: __dev.apiStarts, raw: __raw }));
  ok(r.p.exact && r.running && r.starts >= 1, 'the light program runs on the LUMI: ' + r.p.line);
  ok(same(r.keys, r.want), 'the LUMI keys show exactly the screen colors (App.colors, C major, Help Full): ' + JSON.stringify(r.keys));
  ok(r.raw === 0, 'the LUMI\'s BLOCKS answers never reach the raw MIDI tap (Hub monitor, graders)');

  r = await page.evaluate(async () => {
    const n0 = __sent.length; App.midi.repaint();
    await new Promise(res => setTimeout(res, 150));
    const after = __sent.slice(n0);
    return { notes: after.filter(b => (b[0] & 0xf0) === 0x90 || (b[0] & 0xf0) === 0x80).length, keys: __keys(), want: __want(48, __cmaj) };
  });
  ok(r.notes === 0 && same(r.keys, r.want), 'a repaint sends no note messages while the painter runs (its program ignores them)');

  console.log('# guide now + next (Keys runner, lessons, Songs, Woodshed, Charts, Voice)');
  r = await page.evaluate(async () => {
    App.midi.guide(60, 62);
    await new Promise(res => setTimeout(res, 120));
    const seen = [];
    for (let i = 0; i < 8; i++) { seen.push(__keys()); await new Promise(res => setTimeout(res, 90)); }
    const c = __led(App.colors.forPitch(60)), d = __led(App.colors.forPitch(62));
    App.midi.guide(null, null);
    await new Promise(res => setTimeout(res, 120));
    return { c, d, now: seen.every(k => k[12] === c), dOn: seen.some(k => k[14] === d), dOff: seen.some(k => k[14] === 0),
      others: seen.every(k => k.every((v, i) => i === 12 || i === 14 || v === 0)), back: same(__keys(), __want(48, __cmaj)) };
  });
  ok(r.now && r.others, 'the note to play now (C4) lights steady in its color; the scale steps aside');
  ok(r.dOn && r.dOff, 'the next note (D4) blinks in its color');
  ok(r.back, 'guide cleared: the scale comes back');

  console.log('# Active chords: the chord bright, the rest of the key dim (js/activechords.js)');
  r = await page.evaluate(async () => {
    App.midi.chord([7, 11, 2]);                 // G major in C major
    await new Promise(res => setTimeout(res, 150));
    const k = __keys(), out = { chordOk: true, dimOk: true, offOk: true };
    for (let i = 0; i < 24; i++) {
      const n = 48 + i, pc = n % 12, col = App.colors.forPitch(n);
      if ([7, 11, 2].includes(pc)) { if (k[i] !== __led(col)) out.chordOk = false; }
      else if (__cmaj(n)) { const d = SLLumiBlocks.led(parseInt(col.slice(1), 16), 0.8 * 0.3, false); if (k[i] !== d || !(d > 0)) out.dimOk = false; }
      else if (k[i] !== 0) out.offOk = false;
    }
    App.midi.chord([]);
    await new Promise(res => setTimeout(res, 150));
    out.back = same(__keys(), __want(48, __cmaj));
    return out;
  });
  ok(r.chordOk, 'the chord (G B D) lights at full brightness in its colors');
  ok(r.dimOk, 'the rest of the key lights dim in its colors');
  ok(r.offOk, 'keys outside the key stay dark');
  ok(r.back, 'no chord: the scale comes back as before');

  console.log('# keys pressed on the LUMI flash white');
  r = await page.evaluate(async () => {
    __key(64, true); await new Promise(res => setTimeout(res, 80));
    const held = __keys()[16];
    __key(64, false); await new Promise(res => setTimeout(res, 80));
    return { held, white: __led('#ffffff'), back: __keys()[16], want: __want(48, __cmaj)[16] };
  });
  ok(r.held === r.white && r.back === r.want, 'E4 held = white, released = its color again');

  console.log('# brightness');
  r = await page.evaluate(async () => {
    App.store.set('lights.bright', 40); App.midi.repaint();
    await new Promise(res => setTimeout(res, 150));
    const o = { keys: __keys(), want: __want(48, __cmaj, 40) };
    App.store.set('lights.bright', 80); App.midi.repaint();
    await new Promise(res => setTimeout(res, 150));
    return o;
  });
  ok(same(r.keys, r.want), 'brightness 40% repaints every key at 40% (host 2.2 curve)');

  console.log('# the octave buttons move the window');
  r = await page.evaluate(async () => {
    const evs = []; App.on('midi:range', e => evs.push(e));
    __dev.pressOctave(1);
    await new Promise(res => setTimeout(res, 150));
    const o = { range: App.midi.range(), evs, keys: __keys(), want: __want(60, __cmaj) };
    __dev.pressOctave(-1);
    await new Promise(res => setTimeout(res, 150));
    o.back = App.midi.range().lo; o.keys2 = __keys(); o.want2 = __want(48, __cmaj);
    return o;
  });
  ok(r.range.lo === 60 && r.evs.length >= 1 && r.evs[0].prev === 48, 'octave up: the keybed window is C4-B5 at once (midi:range with prev, so pages switch hands / Live set steps)');
  ok(same(r.keys, r.want), 'the new window already shows its colors (no note needed)');
  ok(r.back === 48 && same(r.keys2, r.want2), 'octave down: back to C3-B4');

  console.log('# pages: Chords, Fretboard, Jam');
  r = await page.evaluate(async () => {
    App.switchTo('chords');
    await new Promise(res => setTimeout(res, 300));
    const k = __keys(), lit = k.map((v, i) => v ? 48 + i : -1).filter(n => n >= 0);
    const name = (document.querySelector('#ch-exname, .ch-exname, [id^="ch-ex-name"]') || {}).textContent || '';
    return { lit, pcs: [...new Set(lit.map(n => n % 12))].sort((a, b) => a - b), name,
      colored: lit.every(n => k[n - 48] === __led(App.colors.forPitch(n))) };
  });
  ok(r.lit.length >= 3 && same(r.pcs, [0, 4, 7]) && r.colored, 'Chords: the chord on screen (C major in C) lights its tones in their colors: ' + JSON.stringify(r.lit));
  r = await page.evaluate(async () => {
    App.switchTo('fretboard');
    await new Promise(res => setTimeout(res, 250));
    return { keys: __keys(), want: __want(48, __cmaj) };
  });
  ok(same(r.keys, r.want), 'a page switch repaints: Fretboard shows the scale again');

  await page.evaluate(() => App.switchTo('jam'));
  await wait(200);
  await page.click('#jam-play');
  r = await page.evaluate(async () => {
    const chords = []; App.on('jam:chord', e => chords.push(e));
    for (let i = 0; i < 60 && !chords.length; i++) await new Promise(res => setTimeout(res, 100));
    await new Promise(res => setTimeout(res, 120));
    const ev = chords[chords.length - 1], k = __keys();
    const lit = k.map((v, i) => v ? 48 + i : -1).filter(n => n >= 0);
    const o = { ev: ev ? ev.name : null, tones: ev ? ev.tones.slice().sort((a, b) => a - b) : [], pcs: [...new Set(lit.map(n => n % 12))].sort((a, b) => a - b), n: lit.length };
    App.switchTo('fretboard');
    await new Promise(res => setTimeout(res, 200));
    o.away = same(__keys(), __want(48, __cmaj));
    App.switchTo('jam');
    await new Promise(res => setTimeout(res, 200));
    o.backPcs = [...new Set(__keys().map((v, i) => v ? (48 + i) % 12 : -1).filter(n => n >= 0))].length;
    document.getElementById('jam-play').click();      // stop
    await new Promise(res => setTimeout(res, 250));
    o.stopped = same(__keys(), __want(48, __cmaj));
    return o;
  });
  ok(r.ev && r.n >= 3 && same(r.pcs, r.tones), 'Jam: the band\'s sounding chord (' + r.ev + ') lights its tones in both octaves: ' + JSON.stringify(r.pcs));
  ok(r.away && r.backPcs >= 3, 'leaving Jam (band still playing) hands the keybed on; coming back lights the chord again');
  ok(r.stopped, 'Stop: the scale is back');

  console.log('# Pads own the keybed');
  r = await page.evaluate(async () => {
    App.switchTo('pads');
    await new Promise(res => setTimeout(res, 250));
    const k = __keys(), lit = k.filter(Boolean).length;
    // white-key layout from C3: lanes 0-6 = C D E F G A B (degree tints), lane 7 = C#3 (the crash, neutral grey -> white)
    const tints = App.colors.degrees().concat(['#c8c2b8']), keys = [48, 50, 52, 53, 55, 57, 59, 49];
    const o = { lit, pad: keys.filter((n, l) => k[n - 48] === SLLumiBlocks.led(SLNotePalette.table[SLNotePalette.nearest(tints[l])], 0.8, false)).length };
    const screen = keys.every((n, l) => (document.querySelector('.pd-pad[data-lane="' + l + '"]') || { style: { getPropertyValue: () => '' } }).style.getPropertyValue('--pd').trim().toLowerCase() === tints[l].toLowerCase());
    o.screen = screen;
    App.switchTo('fretboard');
    await new Promise(res => setTimeout(res, 250));
    o.back = same(__keys(), __want(48, __cmaj));
    return o;
  });
  ok(r.lit === 8 && r.pad === 8 && r.screen, 'Pads: only its 8 pad keys, each in its pad\'s on-screen tint, on a dark LUMI (no night-mode setting needed)');
  ok(r.back, 'leaving Pads: the scale is back');

  console.log('# the pages about the synth: split zones colored per Part');
  // The ONE painter shows a key split's zones on the LUMI (js/lumi-zones.js; the whole rule: suite lumizones). Opened
  // here through the old Gear link, which lands in the Gear section.
  const gear = await newPage(browser, { url: env.GEAR_URL, synth: true, seed: { 'rig.keys': 'synth' } });
  await gear.page.waitForFunction(() => App.midi.painter.state === 'on' && App.rig.keysToSynth(), null, { timeout: 15000 });
  r = await gear.page.evaluate(async () => {
    App.switchTo('modxwave');
    for (let i = 0; i < 100 && !(App.modx.keyParts() && App.modx.keyParts().length); i++) await new Promise(res => setTimeout(res, 50));
    await new Promise(res => setTimeout(res, 300));
    const before = same(__keys(), __want(48, __cmaj));
    SLMidiHub.split.set({ at: 60, parts: [2], port: 'LUMI', on: true });
    await new Promise(res => setTimeout(res, 200));
    const k = __keys(), p2 = SLLumiBlocks.led(SLNotePalette.table[SLNotePalette.nearest('#ff9a3c')], 0.8, false), p1 = SLLumiBlocks.led(SLNotePalette.table[SLNotePalette.nearest('#4d7dff')], 0.8, false);
    const o = { before, low: k.slice(0, 12).every(v => v === p2), high: k.slice(12).every(v => v === p1) };
    App.switchTo('liveset');
    await new Promise(res => setTimeout(res, 250));
    o.live = same(__keys(), k);
    SLMidiHub.split.set(null);
    await new Promise(res => setTimeout(res, 200));
    o.off = same(__keys(), __want(48, __cmaj));
    App.switchTo('fretboard');
    await new Promise(res => setTimeout(res, 250));
    o.away = same(__keys(), __want(48, __cmaj));
    o.starts = __dev.apiStarts;
    return o;
  });
  ok(r.before, 'the MODX Wave page, one Part on every key: the app\'s normal lights');
  ok(r.low && r.high, 'a key split (below C4 -> Part 2): the LUMI lights each zone in its Part\'s keyboard-map color');
  ok(r.live, 'the Live sets page shows the same zones');
  ok(r.off && r.away, 'split removed, and on the Neck page: the normal lights again');
  ok(r.starts === 1, 'one light program for the whole visit: the painter started once (' + r.starts + ')');
  ok(gear.errs.length === 0, 'no page errors on the Gear pages: ' + gear.errs.join(' | '));
  await gear.ctx.close();

  console.log('# LED scale off = dark; lights off / Display off = the LUMI\'s own program');
  r = await page.evaluate(async () => {
    App.midi.setLedMode('off');
    await new Promise(res => setTimeout(res, 150));
    const o = { darkState: App.midi.painter.state, dark: __keys() && __keys().every(v => v === 0) };
    App.midi.setLedMode('auto');
    await new Promise(res => setTimeout(res, 150));
    o.back = same(__keys(), __want(48, __cmaj));
    const n0 = __dev.seen.length;
    App.midi.setLightsOn(false);
    await new Promise(res => setTimeout(res, 150));
    o.offEnd = __dev.seen.slice(n0).includes('cmd2'); o.offRun = __dev.running(); o.offState = App.midi.painter.state; o.offNotes = Object.keys(__lit()).length;
    App.midi.setLightsOn(true);
    for (let i = 0; i < 100 && App.midi.painter.state !== 'on'; i++) await new Promise(res => setTimeout(res, 50));
    await new Promise(res => setTimeout(res, 150));
    o.on = same(__keys(), __want(48, __cmaj));
    const n1 = __dev.seen.length;
    App.midi.setDisplayEnabled(false);
    await new Promise(res => setTimeout(res, 150));
    o.dispEnd = __dev.seen.slice(n1).includes('cmd2'); o.dispRun = __dev.running();
    App.midi.setDisplayEnabled(true);
    for (let i = 0; i < 100 && App.midi.painter.state !== 'on'; i++) await new Promise(res => setTimeout(res, 50));
    await new Promise(res => setTimeout(res, 150));
    o.disp = same(__keys(), __want(48, __cmaj));
    return o;
  });
  ok(r.darkState === 'on' && r.dark && r.back, 'LED scale off: the painter keeps the LUMI dark (night mode without a setting); auto: colors back');
  ok(r.offEnd && !r.offRun && r.offState === 'none' && r.offNotes === 0, 'Lights & help Off: endAPIMode, the LUMI runs its own program again, no note-ons: ' + JSON.stringify([r.offEnd, r.offRun, r.offState, r.offNotes]));
  ok(r.on, 'Lights on again: the painter returns with the screen colors');
  ok(r.dispEnd && !r.dispRun && r.disp, 'LUMI Display off hands the LUMI back too; on again repaints: ' + JSON.stringify([r.dispEnd, r.dispRun, r.disp]));

  console.log('# the Lights & help sheet');
  r = await page.evaluate(async () => {
    App.switchTo('lights');
    await new Promise(res => setTimeout(res, 150));
    const t = (document.querySelector('.lc-painter') || {}).textContent || '';
    App.closeSheet();
    return t;
  });
  ok(/Exact colors/.test(r), 'the sheet says the LUMI shows exact colors: ' + r);

  console.log('# nothing but light traffic, and closing hands it back');
  r = await page.evaluate(async () => {
    const o = { forbidden: __dev.forbidden.slice(), config: __config(), biggest: __dev.biggest };
    const n0 = __dev.seen.length;
    window.dispatchEvent(new Event('pagehide'));
    await new Promise(res => setTimeout(res, 100));
    o.end = __dev.seen.slice(n0).includes('cmd2'); o.run = __dev.running(); o.state = App.midi.painter.state;
    return o;
  });
  ok(r.forbidden.length === 0, 'the LUMI saw no forbidden command (save as default, factory reset, firmware, config writes): ' + JSON.stringify(r.forbidden));
  ok(r.config === 0, 'no old LUMI settings SysEx (night mode / scale mode / colors, dev-id 0x37) was sent');
  ok(r.end && !r.run, 'closing the page (pagehide) sends endAPIMode: the LUMI is back on its own program: ' + JSON.stringify([r.end, r.run, r.state]));
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await ctx.close();

  console.log('# a LUMI that never answers: note messages, then failed:no-answer');
  ({ ctx, page, errs } = await newPage(browser, { mute: true }));
  await wait(300);
  // measured on the messages themselves (a loaded machine gets here later than 1.5 s after the painter's first question)
  r = await page.evaluate(async () => { const at = fn => { const b = __sent.find(fn); return b ? Math.round(b.at) : 0; }; for (let i = 0; i < 100 && !at(b => b[0] === 0x90 && b[2]); i++) await new Promise(res => setTimeout(res, 50)); return { asked: at(b => b[0] === 0xf0), lit: at(b => b[0] === 0x90 && b[2]) }; });
  ok(r.asked > 0 && r.lit - r.asked >= 1400, 'while it looks (first 1.5 s): NOTHING is lit, so the LUMI never flashes its own (white) note lights before the painter takes over (2.8.2): ' + JSON.stringify(r));
  await wait(150);
  r = await page.evaluate(() => {
    const l = __lit(), want = {}; for (let n = 48; n <= 71; n++) if (__cmaj(n)) want[n] = App.colors.lumiVelocity(n);
    return { state: App.midi.painter.state, lit: l, want };
  });
  ok(r.state !== 'on' && same(r.lit, r.want), 'still no answer after 1.5 s: the keys are lit the old way (note-ons, palette velocities): ' + Object.keys(r.lit).length);
  await page.waitForFunction(() => App.midi.painter.state === 'failed', null, { timeout: 12000 });
  r = await page.evaluate(async () => {
    const o = { why: App.midi.painter.why, lit: Object.keys(__lit()).length };
    App.switchTo('lights'); await new Promise(res => setTimeout(res, 120));
    o.line = (document.querySelector('.lc-painter') || {}).textContent || ''; o.retry = !!document.getElementById('lc-painter');
    App.closeSheet();
    const n0 = __sent.length; App.midi.repaint(); App.emit('fb:set', { source: 'test', root: 7, scale: 'major', mode: 1 });
    await new Promise(res => setTimeout(res, 120));
    o.again = __sent.slice(n0).filter(b => b[0] === 0xf0).length;
    o.gLit = Object.keys(__lit()).map(Number).filter(n => n % 12 === 6).length;   // F# lit in G major
    return o;
  });
  ok(r.why === 'no-answer' && r.lit === 14, 'no answer: failed:no-answer, the note-on lights stay');
  ok(/nearest colors/.test(r.line) && r.retry, 'the sheet says so and offers Try exact colors again: ' + r.line);
  ok(r.again === 0 && r.gLit > 0, 'a failed LUMI is not asked again on every repaint; key changes still light the old way');
  await wait(3300);
  r = await page.evaluate(() => App.midi.painter.state);
  ok(r === 'starting', '2.5.5: about 3 s after a failure it tries again by itself: ' + r);
  await page.waitForFunction(() => App.midi.painter.state === 'failed', null, { timeout: 12000 });
  r = await page.evaluate(async () => { App.midi.retryPainter(); await new Promise(res => setTimeout(res, 100)); return App.midi.painter.state; });
  ok(r === 'starting', 'Try again starts the painter once more');
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await ctx.close();

  console.log('# old LUMI firmware: failed:old-firmware, back to note messages');
  ({ ctx, page, errs } = await newPage(browser, { oldFirmware: true }));
  await page.waitForFunction(() => App.midi.painter.state === 'failed', null, { timeout: 15000 });
  await wait(150);
  r = await page.evaluate(() => {
    const l = __lit(), want = {}; for (let n = 48; n <= 71; n++) if (__cmaj(n)) want[n] = App.colors.lumiVelocity(n);
    return { why: App.midi.painter.why, lit: l, want, run: __dev.running(), end: __dev.seen.includes('cmd2') };
  });
  ok(r.why === 'old-firmware' && r.end && !r.run, 'firmware before 1.3.0: the program is not used, endAPIMode sent');
  ok(same(r.lit, r.want), 'and the keys are lit the old way again (note-ons)');
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await ctx.close();

  console.log('# no SysEx permission: note messages, a hint');
  ({ ctx, page, errs } = await newPage(browser, { sysex: false }));
  await wait(400);
  r = await page.evaluate(async () => {
    const o = { sysex: __sysex(), state: App.midi.painter.state, lit: Object.keys(__lit()).length };
    App.switchTo('lights'); await new Promise(res => setTimeout(res, 120));
    o.warn = (document.querySelector('.lc-warn') || {}).textContent || '';
    App.closeSheet();
    return o;
  });
  ok(r.sysex === 0 && r.state === 'none' && r.lit === 14, 'without SysEx: no painter, plain note-on lights');
  ok(/SysEx/.test(r.warn), 'the sheet explains exact colors need the SysEx permission');
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await ctx.close();

  console.log('# another LED keyboard: note-ons, never the painter');
  // 3.0: lights go to a LUMI only. Another LED keyboard gets them after its lights were switched on
  // for THAT keyboard (the Lights sheet's On stores its name in lights.other); until then nothing
  ({ ctx, page, errs } = await newPage(browser, { name: 'Launchkey 49', notLumi: true, seed: { 'lights.on': true } }));
  await wait(500);
  r = await page.evaluate(() => { App.midi.repaint(); return { lit: Object.keys(__lit()).length, sysex: __sysex() }; });
  ok(r.lit === 0 && r.sysex === 0, 'a keyboard that is not a LUMI gets no lights by itself (a synth there would play them): ' + r.lit);
  r = await page.evaluate(() => { App.midi.setLightsOn(true); return { other: App.store.get('lights.other', ''), lit: Object.keys(__lit()).length }; });
  ok(r.other === 'Launchkey 49' && r.lit > 0, 'Lights On in the Lights sheet switches them on for that keyboard: ' + JSON.stringify(r));
  await ctx.close();
  ({ ctx, page, errs } = await newPage(browser, { name: 'Launchkey 49', notLumi: true, seed: { 'lights.on': true, 'lights.other': 'Launchkey 49' } }));
  await wait(500);
  r = await page.evaluate(() => {
    App.midi.repaint();                                 // (the Hub's boot-time 'midi:state' flush can release LED notes sent as music)
    const rg = App.midi.range(); let want = 0;
    for (let n = Math.max(24, rg.lo); n <= Math.min(108, rg.hi); n++) if (__cmaj(n)) want++;
    return { sysex: __sysex(), state: App.midi.painter.state, lit: __lit(), lumi: App.midi.lumi, want };
  });
  ok(!r.lumi && r.sysex === 0 && r.state === 'none', 'a non-LUMI output gets no BLOCKS SysEx and no painter');
  ok(Object.keys(r.lit).length === r.want && r.lit[48] === 127, 'its scale keys light with note-ons (root brightest): ' + Object.keys(r.lit).length + '/' + r.want);
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await ctx.close();

  await browser.close();
  console.log(fails ? 'FAILED ' + fails : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL (crash)', e); process.exit(1); });
