// LUMI PLAYS THE SYNTH (js/midihub.js + js/rig.js, the band in js/synthdeck-modx.js): on
// EVERY page since 3.0 (the three Synth pages only, before) a LUMI's keys play the synth
// on the Hub's output like the synth's own keys, by the one switch App.rig.keys (soundLAB |
// Synth | Both), and soundLAB's own piano stays quiet for the keys that went to the synth: since 2.7 each note goes to the channel of every Part
// with Keyboard Control on (the MODX's Multi mode gives Part N channel N only; the
// MODX filters by range, mute and Scene), MPE channels fold into them, the hold
// pedal, bends only with Key Bend on (2.7.5: as far as soundLAB bends, in each Part's
// own bend range; Scale Lock glides them to scale notes); slide (CC 74) and press never reach it.
// Against a fake MODX (answers the dump with Matt's real "Rule" readback, here with
// Part 3's Keyboard Control off and Part 1 muted, as in his ERY-BUDDY) and a fake
// LUMI (input + output). Checks: before any read (Live first) = channels 1-8 and a
// read starts; notes + releases, MPE fold, what is held back, Key Bend, other pages,
// a key held while leaving, a release follows its press when the map changes, a
// program change, another synth = channel 1, the switch on the Deck's Keyboard map
// and on the Hub (one store), Thru on = still one note per Part, the MODX's own keys
// never loop back, a key split still routes, the band = the LUMI's two octaves and
// it slides when they move; moving the band (2.8.3: arrows, arrow keys, drag) moves the
// LUMI's notes on the MODX by whole octaves; nothing reaches the LUMI, no errors.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const env = require('./env');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }
const J = JSON.stringify;
const SYX = Array.from(fs.readFileSync(path.join(__dirname, 'fixtures', 'modx-rule-readback.syx')));
// the channels (0-based) of the Parts with Keyboard Control on in the patched readback: 1, 2, 4, 5, 6
const KEYS = [0, 1, 3, 4, 5], ALL = [0, 1, 2, 3, 4, 5, 6, 7];
const fan = (st, n, v, chs) => (chs || KEYS).map(c => (st + c) + ' ' + n + ' ' + v);

(async () => {
  const browser = await chromium.launch({ executablePath: env.CHROMIUM, args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 }, deviceScaleFactor: process.env.SL_SHOTS ? 2 : 1 });
  await ctx.addInitScript(({ syx }) => {
    ['help.seen', 'help.done', 'qz.landed', 'midi.wanted'].forEach(k => localStorage.setItem('guitarlab.' + k, 'true'));
    localStorage.setItem('guitarlab.lights.on', 'false');
    localStorage.setItem('guitarlab.midi.outputId', JSON.stringify('lumi'));
    localStorage.setItem('guitarlab.midihub.profile', JSON.stringify('yamaha'));
    const msgs = []; let st = -1;
    for (let i = 0; i < syx.length; i++) { if (syx[i] === 0xF0) st = i; else if (syx[i] === 0xF7 && st >= 0) { msgs.push(syx.slice(st, i + 1)); st = -1; } }
    // Part 3 (Part block 31 02 00): Keyboard Control (data byte 23) off; Part 1 (31 00 00): Mute (byte 24) on;
    // Part 5 (31 04 00): Pitch Bend Range Upper / Lower (bytes 32 / 33) +12 / -12 (the others keep his +2 / -2)
    const patch = (m, idx, v) => { m[11 + idx] = v; let sum = 0; for (let i = 7; i < m.length - 2; i++) sum += m[i]; m[m.length - 2] = (128 - (sum & 127)) & 127; };
    msgs.forEach(m => {
      if (m[8] === 0x31 && m[10] === 0 && m[9] === 2) patch(m, 23, 0);
      if (m[8] === 0x31 && m[10] === 0 && m[9] === 0) patch(m, 24, 1);
      if (m[8] === 0x31 && m[10] === 0 && m[9] === 4) { patch(m, 32, 64 + 12); patch(m, 33, 64 - 12); }
    });
    window.__by = { lumi: [], modx1: [], juno: [] }; window.__params = {};
    const modxIn = { id: 'mi', name: 'MODX-1', state: 'connected', onmidimessage: null };
    const lumiIn = { id: 'li', name: 'LUMI Keys BLOCK', state: 'connected', onmidimessage: null };
    const reply = (b) => setTimeout(() => modxIn.onmidimessage && modxIn.onmidimessage({ data: new Uint8Array(b) }), 2);
    const modxOut = { id: 'modx1', name: 'MODX-1', state: 'connected', send: b => {
      const a = Array.from(b); window.__by.modx1.push(a);
      if (a[0] !== 0xF0 || a[1] !== 0x43) return;
      if ((a[2] & 0xF0) === 0x20 && a[6] === 0x0E && a[7] === 0x25) { msgs.forEach((m, i) => setTimeout(() => modxIn.onmidimessage({ data: new Uint8Array(m) }), 3 + i * 0.2)); return; }
      if ((a[2] & 0xF0) === 0x10) { window.__params[a.slice(6, 9).join(',')] = a.slice(9, a.length - 1); return; }
      if ((a[2] & 0xF0) === 0x30) { const d = window.__params[a.slice(6, 9).join(',')]; if (d) reply([0xF0, 0x43, 0x10, 0x7F, 0x1C, 0x07].concat(a.slice(6, 9), d, [0xF7])); }
    } };
    const lumiOut = { id: 'lumi', name: 'LUMI Keys BLOCK', state: 'connected', send: b => { const a = Array.from(b); if (a[0] < 0xF0) window.__by.lumi.push(a); } };
    const junoOut = { id: 'juno', name: 'JUNO-DS', state: 'connected', send: b => { const a = Array.from(b); if (a[0] < 0xF0) window.__by.juno.push(a); } };
    const access = { inputs: new Map([['mi', modxIn], ['li', lumiIn]]), outputs: new Map([['lumi', lumiOut], ['modx1', modxOut], ['juno', junoOut]]), sysexEnabled: true, onstatechange: null };
    navigator.requestMIDIAccess = () => Promise.resolve(access);
    window.__fromModx = (bytes) => modxIn.onmidimessage({ data: new Uint8Array(bytes) });
    window.__fromLumi = (bytes) => lumiIn.onmidimessage && lumiIn.onmidimessage({ data: new Uint8Array(bytes) });
    window.__wait = (ms) => new Promise(r => setTimeout(r, ms));
    window.__q = (s) => document.querySelector(s);
    window.__clear = () => { __by.modx1.length = 0; __by.lumi.length = 0; __by.juno.length = 0; };
    // the musical messages the synth got (notes, bends, pressure, CCs but the panic / cleanup ones)
    window.__got = () => __by.modx1.filter(b => b[0] >= 0x80 && b[0] < 0xF0 && !((b[0] & 0xF0) === 0xB0 && [120, 123].includes(b[1]))).map(b => b.join(' '));
    window.__play = async (bytes, ms) => { __fromLumi(bytes); await __wait(ms || 40); };
  }, { syx: SYX });
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(env.GEAR_URL);
  await page.waitForFunction(() => window.App && App.midi && App.midi.ready && App.midi.hasOutput && App.active === 'deck');

  console.log('# Live first, nothing read yet: channels 1-8, and a read starts');
  const z = await page.evaluate(async () => {
    App.switchTo('liveset'); await __wait(250);
    const o = { before: !!SLDeckModx.state().perf, parts: SLDeckModx.keyParts() };
    __clear(); await __play([0x90, 60, 100]); await __play([0x80, 60, 40]); o.first = __got();
    for (let i = 0; i < 60 && !SLDeckModx.state().perf; i++) await __wait(100);
    o.read = !!SLDeckModx.state().perf; o.keyParts = SLDeckModx.keyParts();
    o.kbd = SLDeckModx.state().perf && SLDeckModx.state().perf.parts.map(p => p.part + ':' + (p.kbdCtrl ? 'k' : '-') + (p.mute ? 'm' : ''));
    __clear(); await __play([0x90, 62, 90]); await __play([0x80, 62, 0]); o.next = __got();
    return o;
  });
  ok(!z.before && z.parts === 'all', 'before the MODX is read, the LUMI aims at every keyboard Part (1-8): ' + J(z.parts));
  ok(J(z.first) === J(fan(144, 60, 100, ALL).concat(fan(128, 60, 40, ALL))), 'so a key goes to channels 1-8 (the MODX sorts out which Parts sound): ' + J(z.first));
  ok(z.read && J(z.keyParts) === J([1, 2, 4, 5, 6]), 'the key started a read from the Live page; Parts with Keyboard Control on = 1, 2, 4, 5, 6: ' + J([z.keyParts, z.kbd]));
  ok(J(z.next) === J(fan(144, 62, 90).concat(fan(128, 62, 0))), 'after the read a key goes to exactly those Parts\u2019 channels (muted Part 1 too, Part 3 not): ' + J(z.next));

  console.log('# the Deck: the LUMI plays every Part the MODX\u2019s own keys play');
  const a = await page.evaluate(async () => {
    App.switchTo('deck');
    for (let i = 0; i < 60 && !SLDeckModx.state().perf; i++) await __wait(100);
    await __wait(300);
    const o = { perf: !!SLDeckModx.state().perf, heard: App.midi.inputsHeard.map(p => p.name), on: SLMidiHub.api.lumiPlays() };
    __clear();
    await __play([0x90, 60, 100]); o.on1 = __got();
    __clear(); await __play([0x80, 60, 40]); o.off1 = __got();
    __clear(); await __play([0x92, 62, 90]); await __play([0x93, 66, 80]); o.mpeOn = __got();
    __clear(); await __play([0x82, 62, 0]); o.mpeOff = __got(); await __play([0x83, 66, 0]);
    __clear(); await __play([0xB2, 74, 50]); await __play([0xD2, 70]); await __play([0xA2, 62, 30]); await __play([0xB2, 1, 64]); o.heldBack = __got();
    __clear(); await __play([0xB0, 64, 127]); await __play([0xB0, 64, 0]); o.pedal = __got();
    o.lumiOut = __by.lumi.slice();
    return o;
  });
  ok(a.perf && a.heard.join('|') === 'MODX-1|LUMI Keys BLOCK', 'the MODX view read the sound, both keyboards are heard: ' + J(a.heard));
  ok(a.on === true, 'LUMI plays is on by default');
  ok(J(a.on1) === J(fan(144, 60, 100)), 'a LUMI key = a note on each keyboard Part\u2019s channel (1, 2, 4, 5, 6): ' + J(a.on1));
  ok(J(a.off1) === J(fan(128, 60, 40)), 'its release follows on the same channels (with its release speed): ' + J(a.off1));
  ok(J(a.mpeOn) === J(fan(144, 62, 90).concat(fan(144, 66, 80))), 'the LUMI\u2019s MPE channels (one per key) fold into the same Parts: ' + J(a.mpeOn));
  ok(J(a.mpeOff) === J(fan(128, 62, 0)), 'a key\u2019s release stops only that key: ' + J(a.mpeOff));
  ok(a.heldBack.length === 0, 'slide (CC 74), press, poly press and other controls never reach the MODX: ' + J(a.heldBack));
  ok(J(a.pedal) === J(fan(176, 64, 127).concat(fan(176, 64, 0))), 'the hold pedal does, to every keyboard Part: ' + J(a.pedal));
  ok(a.lumiOut.length === 0, 'nothing went back to the LUMI: ' + J(a.lumiOut));

  console.log('# bends only with Key Bend on');
  const b = await page.evaluate(async () => {
    const o = {};
    App.midi.setBendOn(false); __clear();
    await __play([0x92, 64, 80]); await __play([0xE2, 0, 80]); o.off = __got(); await __play([0x82, 64, 0]);
    App.midi.setBendOn(true); App.midi.setBendRange(48); __clear();
    await __play([0x93, 65, 80]); await __play([0xE3, 0x2b, 0x41]); o.on = __got();     // one key of slide (8192 + 171)
    __clear(); App.midi.setBendRange(96); await __play([0xE3, 0x2b, 0x41]); o.x2 = __got();   // Bend strength x2
    App.midi.setBendRange(48); await __play([0xE3, 0, 0x40]); await __play([0x83, 65, 0]);
    // a slid key let go without its bend coming back (a LUMI need not send it): the next key
    // starts in tune; a key still held keeps its bend when another key goes down
    await __play([0x93, 65, 80]); await __play([0xE3, 0x2b, 0x41]); await __play([0x83, 65, 0]);
    __clear(); await __play([0x94, 67, 80]); o.fresh = __got(); await __play([0x84, 67, 0]);
    await __play([0x93, 65, 80]); await __play([0xE3, 0x2b, 0x41]);
    __clear(); await __play([0xE4, 0, 0x40]); await __play([0x94, 67, 80]); o.keep = __got();
    await __play([0x84, 67, 0]); await __play([0xE3, 0, 0x40]); await __play([0x83, 65, 0]);
    App.midi.setBendOn(false); await __wait(60);
    o.ranges = [1, 2, 4, 5, 6].map(n => SLDeckModx.bendRange(n));
    return o;
  });
  // 2.7.5: what soundLAB hears (one key of slide = one half step at x1) goes to each Part in ITS
  // bend range: his Parts +/-2 (half way up), the patched Part 5 +/-12 (a twelfth); x2 = two half
  // steps = the top of +/-2. Before, the bytes went as they came: 1/24 of a half step on the MODX.
  const semi = 171 / 8192 * 48, at = (s, up) => Math.max(0, Math.min(16383, Math.round(8192 + s / up * 8191)));
  const pb = (s) => KEYS.map(c => { const v = at(s, c === 4 ? 12 : 2); return (224 + c) + ' ' + (v & 127) + ' ' + (v >> 7); });
  ok(J(b.off) === J(fan(144, 64, 80)), 'Key Bend off: the note plays, the bend does not: ' + J(b.off));
  ok(J(b.ranges) === J([1, 2, 4, 5, 6].map(n => ({ up: n === 5 ? 12 : 2, down: n === 5 ? -12 : -2, on: true }))), 'the Deck reads each Part\u2019s own bend range from the MODX: ' + J(b.ranges));
  ok(J(b.on) === J(fan(144, 65, 80).concat(pb(semi))), 'Key Bend on: one key of slide bends every keyboard Part one half step, each in its own range: ' + J(b.on));
  ok(J(b.x2) === J(pb(2 * semi)), 'Bend strength x2: two half steps (the top of a +/-2 Part): ' + J(b.x2));
  ok(J(b.fresh) === J(KEYS.map(c => (224 + c) + ' 0 64').concat(fan(144, 67, 80))), 'a bent key let go without its bend coming back: the next key starts in tune (the bend goes first): ' + J(b.fresh));
  ok(J(b.keep) === J(pb(semi).concat(fan(144, 67, 80))), 'a bent key still held keeps its bend when another key goes down: ' + J(b.keep));

  console.log('# Scale Lock (2.7.5): the LUMI\u2019s bend skips notes outside the scale and glides to the next scale note');
  const sl = await page.evaluate(async () => {
    const o = {}, bends = () => { const m = {}; __got().map(x => x.split(' ').map(Number)).filter(a => (a[0] & 0xF0) === 0xE0).forEach(a => (m[a[0] & 15] = m[a[0] & 15] || []).push((a[2] << 7) | a[1])); return m; };
    const key = (root, scale) => { App.store.set('fb.root', root); App.store.set('fb.scale', scale); App.emit('fb:set', { source: 't', root, scale, mode: 1 }); };
    App.midi.setBendOn(true); App.midi.setBendRange(48); key(0, 'major'); App.scaleLock.set(true); await __wait(40);
    await __play([0x92, 60, 90]);                                   // C on the LUMI's channel 3
    __clear(); await __play([0xE2, 0x2b, 0x41], 300); o.up = bends();     // a half step: C# is not in C major
    __clear(); await __play([0xE2, 0, 0x40], 300); o.back = bends();
    // held near the line between two notes (a 0.15 half-step band each side of it): 0.55 of
    // a half step stays on C, 0.70 goes to D, back to 0.45 stays on D, 0.30 goes home to C
    __clear(); await __play([0xE2, 94, 64], 200); o.h55 = bends();      // 8192 + 94 = 0.55
    __clear(); await __play([0xE2, 119, 64], 300); o.h70 = bends();     // 8192 + 119 = 0.70
    __clear(); await __play([0xE2, 77, 64], 200); o.h45 = bends();      // 8192 + 77 = 0.45
    __clear(); await __play([0xE2, 51, 64], 300); o.h30 = bends();      // 8192 + 51 = 0.30
    await __play([0x82, 60, 0]);
    // A minor pentatonic: up from A the next scale note is C, 3 half steps, past his Parts' +2: the
    // bend stays on A (never stops on A# or B); down, G (2 half steps) is in reach
    key(9, 'minorPent'); await __wait(40);
    await __play([0x92, 57, 90]);
    __clear(); await __play([0xE2, 0x2b, 0x41], 250); o.far = bends();
    __clear(); await __play([0xE2, 0x55, 0x3E], 300); o.down = bends();   // 8192 - 171
    __clear(); await __play([0xE2, 0, 0x40], 300); await __play([0x82, 57, 0]);
    // Key Bend off in the middle of a glide: nothing bends after the synth is put back in tune
    key(0, 'major'); await __wait(40); await __play([0x92, 60, 90]); __clear();
    __fromLumi([0xE2, 0x2b, 0x41]); await __wait(20); App.midi.setBendOn(false);
    const mark = __by.modx1.length; await __wait(200);
    o.after = __by.modx1.slice(mark).filter(b => (b[0] & 0xF0) === 0xE0 && !(b[1] === 0 && b[2] === 64));
    await __play([0x82, 60, 0]); App.scaleLock.set(false); key(0, 'major');
    return o;
  });
  // a glide: at least one step on the way, each step further, ending on the scale note
  const steps = (m, last) => KEYS.every(c => { const a = m[c] || [], end = typeof last === 'function' ? last(c) : last; return a.length >= 2 && a[a.length - 1] === end && a.every((v, i) => !i || (end > a[0] ? v > a[i - 1] : v < a[i - 1])); });
  ok(steps(sl.up, c => at(2, c === 4 ? 12 : 2)), 'C major, from C: a half-step bend skips C# and glides up to D on every Part (the top of +/-2; 2/12 on Part 5): ' + J(sl.up));
  ok(steps(sl.back, 8192), 'letting go glides back to C: ' + J(sl.back));
  ok(Object.keys(sl.h55).length === 0 && steps(sl.h70, c => at(2, c === 4 ? 12 : 2)) && Object.keys(sl.h45).length === 0 && steps(sl.h30, 8192),
    'a key held half bent never warbles between two notes: 0.55 of a half step stays on C, 0.70 glides to D, back to 0.45 stays on D, 0.30 glides home: ' + J([sl.h55, sl.h70[0], sl.h45, sl.h30[0]]));
  ok(Object.keys(sl.far).length === 0, 'A minor pentatonic, from A: C is 3 half steps up, past the Parts\u2019 +2, so the bend stays on A (never on A# or B): ' + J(sl.far));
  ok(steps(sl.down, c => (c === 4 ? Math.round(8192 - 2 / 12 * 8192) : 0)), 'down from A it glides to G, in the scale and in reach: ' + J(sl.down));
  ok(sl.after.length === 0, 'Key Bend off during a glide: no bend after the reset: ' + J(sl.after));

  console.log('# other pages; a key held while leaving');
  const c = await page.evaluate(async () => {
    const o = {};
    __clear(); await __play([0x90, 67, 99]); o.held = __got();
    App.switchTo('helix'); await __wait(150);
    __clear(); await __play([0x80, 67, 0]); o.release = __got();
    __clear(); await __play([0x90, 69, 99]); await __play([0x80, 69, 0]); o.helix = __got();
    // 3.0: every page, and soundLAB's own piano stays quiet for the keys that went to the synth
    const mutes = []; App.on('midi:note', d => { if (d.on) mutes.push(!!d.mute); });
    App.switchTo('quiz'); await __wait(150);
    __clear(); await __play([0x90, 69, 99]); await __play([0x80, 69, 0]); o.quiz = __got();
    App.switchTo('piano'); await __wait(150);
    __clear(); await __play([0x90, 69, 99]); await __play([0x80, 69, 0]); o.piano = __got();
    o.quiet = mutes.slice();
    // the one switch (My gear, the Hub, the Deck): Both = the synth and soundLAB; soundLAB = nothing goes to the synth
    App.rig.keys('both'); mutes.length = 0;
    __clear(); await __play([0x90, 69, 99]); await __play([0x80, 69, 0]); o.both = __got(); o.bothQuiet = mutes.slice();
    App.rig.keys('app'); mutes.length = 0;
    __clear(); await __play([0x90, 69, 99]); await __play([0x80, 69, 0]); o.app = __got(); o.appQuiet = mutes.slice();
    o.appStore = App.store.get('midihub.lumiPlays', null);
    App.rig.keys('synth');
    App.switchTo('liveset'); await __wait(200);
    __clear(); await __play([0x90, 70, 99]); await __play([0x80, 70, 0]); o.live = __got();
    App.switchTo('midihub'); await __wait(250);
    __clear(); await __play([0x90, 71, 99]); await __play([0x80, 71, 0]); o.hub = __got();
    o.hubBox = __q('#mh-keys') && __q('#mh-keys').value;
    return o;
  });
  ok(J(c.held) === J(fan(144, 67, 99)) && J(c.release) === J(fan(128, 67, 0)), 'a key held on the Deck is released on the MODX after leaving: ' + J([c.held, c.release]));
  const A69 = J(fan(144, 69, 99).concat(fan(128, 69, 0)));
  ok(J(c.helix) === A69 && J(c.quiz) === A69 && J(c.piano) === A69, '3.0: the LUMI plays the MODX on EVERY page (Helix, Exercises, Piano), each key once per Part: ' + J([c.helix.length, c.quiz.length, c.piano.length]));
  ok(c.quiet.join() === 'true,true', 'and soundLAB\u2019s own piano stays quiet for those keys (no doubled sound): ' + J(c.quiet));
  ok(J(c.both) === A69 && c.bothQuiet.join() === 'false', 'the LUMI plays Both: the synth gets the key and soundLAB sounds it too: ' + J([c.both.length, c.bothQuiet]));
  ok(c.app.length === 0 && c.appQuiet.join() === 'false' && c.appStore === false, 'the LUMI plays soundLAB: nothing goes to the synth, soundLAB sounds it (the old setting is kept in step): ' + J([c.app, c.appQuiet, c.appStore]));
  ok(J(c.live) === J(fan(144, 70, 99).concat(fan(128, 70, 0))), 'on Live it does: ' + J(c.live));
  ok(J(c.hub) === J(fan(144, 71, 99).concat(fan(128, 71, 0))) && c.hubBox === 'synth', 'on the Hub it does, and its “LUMI plays” picker says Synth: ' + J([c.hub.length, c.hubBox]));

  console.log('# a release follows its press; a program change; another synth');
  const r = await page.evaluate(async () => {
    App.switchTo('deck'); await __wait(300);
    const o = {}, part2 = SLDeckModx.state().perf.parts.filter(p => p.part === 2)[0];
    __clear(); await __play([0x90, 74, 90]); o.press = __got();
    part2.kbdCtrl = false;                                   // the map changes while the key is down
    __clear(); await __play([0x80, 74, 0]); o.release = __got();
    __clear(); await __play([0x90, 76, 90]); await __play([0x80, 76, 0]); o.after = __got();
    part2.kbdCtrl = true;
    __fromModx([0xC0, 4]); await __wait(30);                 // another sound on the MODX: aim at 1-8 until it is read again
    o.stale = SLDeckModx.keyParts();
    __clear(); await __play([0x90, 77, 90]); await __play([0x80, 77, 0]); o.during = __got();
    for (let i = 0; i < 60 && (SLDeckModx.state().reading || SLDeckModx.keyParts() === 'all'); i++) await __wait(100);
    __clear(); await __play([0x90, 79, 90]); await __play([0x80, 79, 0]); o.reread = __got();
    SLMidiHub.api.set('outId', 'juno'); await __wait(60);
    o.junoParts = SLDeckModx.keyParts();
    __clear(); await __play([0x90, 81, 90]); await __play([0x80, 81, 0]); o.juno = __by.juno.map(b => b.join(' ')); o.junoModx = __got();
    SLMidiHub.api.set('outId', null); await __wait(60);
    o.backOut = SLMidiHub.outId;
    return o;
  });
  const NO2 = [0, 3, 4, 5];
  ok(J(r.press) === J(fan(144, 74, 90)) && J(r.release) === J(fan(128, 74, 0)), 'a key\u2019s release goes to the channels its press went to, even when the Parts change meanwhile: ' + J([r.press, r.release]));
  ok(J(r.after) === J(fan(144, 76, 90, NO2).concat(fan(128, 76, 0, NO2))), 'the next key follows the new map (Part 2 off): ' + J(r.after));
  ok(r.stale === 'all' && J(r.during) === J(fan(144, 77, 90, ALL).concat(fan(128, 77, 0, ALL))), 'right after a program change a key goes to 1-8: ' + J([r.stale, r.during]));
  ok(J(r.reread) === J(fan(144, 79, 90).concat(fan(128, 79, 0))), 'then the MODX is read again and the keys go to its keyboard Parts: ' + J(r.reread));
  ok(r.junoParts === null && J(r.juno) === J(['144 81 90', '128 81 0']) && r.junoModx.length === 0, 'another synth on the Hub\u2019s output: channel 1 only, as before: ' + J([r.junoParts, r.juno, r.junoModx]));
  ok(r.backOut === 'modx1', 'the output is back on the MODX: ' + J(r.backOut));

  console.log('# Thru on: still one note; the MODX\u2019s own keys never come back');
  const d = await page.evaluate(async () => {
    const o = {};
    SLMidiHub.api.set('thru', true); await __wait(50);
    __clear(); await __play([0x92, 72, 90]); await __play([0x82, 72, 0]); o.thru = __got();
    SLMidiHub.api.set('thru', false); await __wait(50);
    __clear(); __fromModx([0x90, 60, 90]); __fromModx([0x80, 60, 0]); await __wait(60); o.modx = __got();
    return o;
  });
  ok(J(d.thru) === J(fan(144, 72, 90).concat(fan(128, 72, 0))), 'with Thru on the LUMI key still goes once per Part: ' + J(d.thru));
  ok(d.modx.length === 0, 'the MODX\u2019s own keys are never sent back to it: ' + J(d.modx));

  console.log('# a key split still routes the LUMI\u2019s low keys');
  const e = await page.evaluate(async () => {
    const o = {};
    SLMidiHub.split.set({ at: 60, parts: [2], port: 'LUMI' }); await __wait(50);
    __clear(); await __play([0x90, 48, 90]); await __play([0x80, 48, 0]); await __play([0x92, 64, 90]); await __play([0x82, 64, 0]); o.split = __got();
    SLMidiHub.split.set(null); await __wait(50);
    return o;
  });
  ok(J(e.split) === J(['145 48 90', '129 48 0', '144 64 90', '128 64 0']), 'a key split on the Hub routes the zones itself: below = Part 2 (channel 2), above = channel 1: ' + J(e.split));

  console.log('# the Deck\u2019s Keyboard map: the switch and the band');
  const f = await page.evaluate(async () => {
    App.switchTo('deck'); await __wait(400);
    const btn = __q('#dx-lumibtn'), band = __q('#dx-lumiband'), kb = __q('#panel-deck .dx-kbd'), pill = __q('#dx-lumipill'), tag = () => pill.querySelector('b').textContent;
    const box = (el) => { const r = el.getBoundingClientRect(); return { l: Math.round(r.left), w: Math.round(r.width), h: Math.round(r.height) }; };
    const keyBox = (n) => { const r = __q('.dx-kbd rect[data-n="' + n + '"]').getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right) }; };
    const o = { range: App.midi.range() };
    o.btn = { shown: !!btn && !btn.hidden && btn.offsetParent !== null, text: btn && btn.textContent, pressed: btn && btn.getAttribute('aria-pressed') };
    o.band = { shown: !!band && !band.hidden && !pill.hidden, tag: tag(), label: band && band.getAttribute('aria-label') };
    o.bandBox = box(band); o.kbBox = box(kb); o.lo = keyBox(o.range.lo); o.hi = keyBox(o.range.hi);
    // the LUMI's octave buttons move its notes: the first note above the window moves it (the painter says so at once)
    App.midi.learnRange(o.range.hi + 5); await __wait(400);
    o.range2 = App.midi.range(); o.tag2 = tag(); o.bandBox2 = box(band); o.lo2 = keyBox(o.range2.lo);
    App.midi.learnRange(o.range.lo); await __wait(400);
    o.tag3 = tag();
    // the switch: off = no notes, no band; the Hub's box follows; on again
    btn.click(); await __wait(80);
    o.offBtn = { text: btn.textContent, pressed: btn.getAttribute('aria-pressed') }; o.offBand = band.hidden; o.store = App.store.get('midihub.lumiPlays', null);
    __clear(); await __play([0x90, 60, 90]); await __play([0x80, 60, 0]); o.offNotes = __got();
    o.hubBox = __q('#mh-keys').value;
    btn.click(); await __wait(80);
    o.onBtn = btn.textContent; o.onBand = !band.hidden;
    __clear(); await __play([0x90, 60, 90]); await __play([0x80, 60, 0]); o.onNotes = __got();
    return o;
  });
  ok(f.btn.shown && f.btn.text === 'LUMI plays: On' && f.btn.pressed === 'true', 'the Keyboard map shows the switch, on: ' + J(f.btn));
  ok(f.band.shown && f.range.lumi && f.range.keys === 24, 'the band shows the LUMI\u2019s 24 keys: ' + J([f.band, f.range]));
  ok(f.band.tag === 'LUMI C2–B3' && /C2 to B3/.test(f.band.label), 'it names them in MODX names (middle C = C3): ' + f.band.tag);
  ok(Math.abs(f.bandBox.l - f.lo.l) <= 4 && Math.abs((f.bandBox.l + f.bandBox.w) - f.hi.r) <= 4, 'it sits over exactly those keys: ' + J([f.bandBox, f.lo, f.hi]));
  ok(f.range2.lo === f.range.lo + 12 && f.tag2 === 'LUMI C3–B4' && f.lo2.l - f.lo.l > 50 && Math.abs(f.bandBox2.l - f.lo2.l) <= 4, 'an octave up slides the band one octave right: ' + J([f.tag2, f.bandBox2, f.lo2]));
  ok(f.tag3 === 'LUMI C2–B3', 'and back down: ' + f.tag3);
  ok(f.offBtn.text === 'LUMI plays: Off' && f.offBtn.pressed === 'false' && f.offBand && f.store === false, 'tap = off: the switch says Off, the band goes, it is saved: ' + J([f.offBtn, f.offBand, f.store]));
  ok(f.offNotes.length === 0 && f.hubBox === 'app', 'off: the LUMI no longer plays the MODX, the Hub\u2019s picker says soundLAB too: ' + J([f.offNotes, f.hubBox]));
  ok(f.onBtn === 'LUMI plays: On' && f.onBand && J(f.onNotes) === J(fan(144, 60, 90).concat(fan(128, 60, 0))), 'tap again = on: ' + J([f.onBtn, f.onNotes]));

  console.log('# moving the band (2.8.3): drag it, its arrows or the arrow keys move the LUMI an octave at a time');
  const mv = await page.evaluate(async () => {
    const band = __q('#dx-lumiband'), pill = __q('#dx-lumipill'), tag = () => pill.querySelector('b').textContent;
    const down = pill.querySelector('[data-lumimove="-1"]'), up = pill.querySelector('[data-lumimove="1"]');
    const keyL = (n) => Math.round(__q('.dx-kbd rect[data-n="' + n + '"]').getBoundingClientRect().left);
    const o = { range: App.midi.range(), role: band.getAttribute('role'), now0: band.getAttribute('aria-valuenow'), room: SLMidiHub.api.lumiShiftRoom() };
    down.click(); await __wait(400);
    o.downTag = tag(); o.downStore = App.store.get('midihub.lumiOct', null); o.downL = Math.round(band.getBoundingClientRect().left); o.downKey = keyL(o.range.lo - 12);
    __clear(); await __play([0x90, 60, 90]); o.lit = !!__q('.dx-kbd rect[data-n="48"].lit') && !__q('.dx-kbd rect[data-n="60"].lit');
    await __play([0x80, 60, 0]); o.downNotes = __got();
    // a key held while the band moves: its release goes where its press went
    __clear(); await __play([0x90, 62, 90]); up.click(); up.click(); await __wait(100); o.upTag = tag();
    await __play([0x80, 62, 0]); await __play([0x90, 62, 91]); await __play([0x80, 62, 0]); o.heldNotes = __got();
    o.unlit = !__q('.dx-kbd rect.lit');
    // the arrow keys on the band; Home / End = as far as it goes; its arrows grey out at the ends
    band.focus();
    const key = (k) => band.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
    key('ArrowLeft'); await __wait(60); o.keyLeft = tag();
    key('End'); await __wait(60); o.endTag = tag(); o.upOff = up.disabled; o.endNow = band.getAttribute('aria-valuenow');
    key('Home'); await __wait(60); o.homeTag = tag(); o.downOff = down.disabled;
    // drag: under half an octave of keys = stays, past it = the next C; back the other way
    SLMidiHub.api.lumiShift(0); await __wait(400);
    const kb = __q('#panel-deck .dx-kbd').getBoundingClientRect(), oct = kb.width * 7 / 52;   // 52 white keys
    const b0 = band.getBoundingClientRect(), x = b0.left + b0.width / 2, y = b0.top + b0.height / 2;
    const pe = (type, cx) => band.dispatchEvent(new PointerEvent(type, { pointerId: 7, clientX: cx, clientY: y, bubbles: true, cancelable: true, button: 0 }));
    pe('pointerdown', x); pe('pointermove', x + oct * 0.4); await __wait(30); o.drag04 = tag();
    pe('pointermove', x + oct * 1.1); await __wait(30); o.drag11 = tag();
    pe('pointermove', x - oct * 1.6); await __wait(30); o.dragM16 = tag();
    pe('pointerup', x - oct * 1.6); await __wait(60); o.dragStore = App.store.get('midihub.lumiOct', null);
    SLMidiHub.api.lumiShift(0); await __wait(400); o.backTag = tag();
    return o;
  });
  ok(mv.role === 'slider' && mv.now0 === '0' && J(mv.room) === J({ min: -4, max: 4 }), 'the band is a slider, at 0, and can go 4 octaves either way from C2: ' + J([mv.role, mv.now0, mv.room]));
  ok(mv.downTag === 'LUMI C1–B2' && mv.downStore === -1 && Math.abs(mv.downL - mv.downKey) <= 4, 'its left arrow moves it an octave down, onto C1 (kept): ' + J([mv.downTag, mv.downStore, mv.downL, mv.downKey]));
  ok(J(mv.downNotes) === J(fan(144, 48, 90).concat(fan(128, 48, 0))) && mv.lit, 'the LUMI’s C3 key now plays C2 on the MODX, and the map lights C2: ' + J([mv.downNotes, mv.lit]));
  ok(mv.upTag === 'LUMI C3–B4' && J(mv.heldNotes) === J(fan(144, 50, 90).concat(fan(128, 50, 0), fan(144, 74, 91), fan(128, 74, 0))) && mv.unlit,
    'a key held while the band moves is let go where it sounded; the next press plays in the new octave: ' + J([mv.upTag, mv.heldNotes]));
  ok(mv.keyLeft === 'LUMI C2–B3' && mv.endTag === 'LUMI C6–B7' && mv.endNow === '4' && mv.upOff && mv.homeTag === 'LUMI C-2–B-1' && mv.downOff,
    'the arrow keys move it an octave, End / Home as far as it goes, and the arrow there greys out: ' + J([mv.keyLeft, mv.endTag, mv.homeTag, mv.upOff, mv.downOff]));
  ok(mv.drag04 === 'LUMI C2–B3' && mv.drag11 === 'LUMI C3–B4' && mv.dragM16 === 'LUMI C0–B1' && mv.dragStore === -2 && mv.backTag === 'LUMI C2–B3',
    'dragging snaps it from C to C (less than half an octave stays): ' + J([mv.drag04, mv.drag11, mv.dragM16, mv.dragStore, mv.backTag]));

  console.log('# octaves with the band moved an octave (2.8.10): no key hangs or goes dead');
  const oc = await page.evaluate(async () => {
    const was = SLMidiHub.api.lumiShift(), count = (st, n) => __got().filter(m => (m.split(' ')[0] & 0xF0) === st && m.split(' ')[1] === String(n)).length;
    SLMidiHub.api.lumiShift(1); __clear();
    await __play([0x90, 48, 90], 10); await __play([0x90, 60, 90], 10); await __play([0x80, 48, 0], 10); await __play([0x80, 60, 0], 40);
    const o = { on: count(0x90, 72), off: count(0x80, 72) };
    SLMidiHub.api.lumiShift(0); await __wait(60); __clear();
    await __play([0x90, 60, 90], 10); o.again = count(0x90, 60); await __play([0x80, 60, 0], 40);
    SLMidiHub.api.lumiShift(was); __clear();
    return o;
  });
  ok(oc.on === 5 && oc.off === 5 && oc.again === 5, 'both keys of an octave let go on the synth, and the key plays again after the next move: ' + J(oc));

  if (process.env.SL_SHOTS) {
    await page.evaluate(async () => { __fromLumi([0x90, 52, 90]); __fromLumi([0x90, 55, 90]); __fromLumi([0x90, 59, 90]); await __wait(200); __q('#dx-mapcard').scrollIntoView({ block: 'center' }); await __wait(300); });
    await page.locator('#dx-mapcard').screenshot({ path: path.join(process.env.SL_SHOTS, 'lumiplays-map.png') });
    await page.evaluate(async () => { __fromLumi([0x80, 52, 0]); __fromLumi([0x80, 55, 0]); __fromLumi([0x80, 59, 0]); App.midi.learnRange(App.midi.range().hi + 1); await __wait(500); });
    await page.locator('#dx-mapcard').screenshot({ path: path.join(process.env.SL_SHOTS, 'lumiplays-map-up.png') });
    await page.evaluate(async () => { App.midi.learnRange(App.midi.range().lo - 1); await __wait(400); });
  }

  console.log('# the LUMI\u2019s ports and the page');
  ok(errs.length === 0, 'no page errors: ' + J(errs));
  await browser.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
