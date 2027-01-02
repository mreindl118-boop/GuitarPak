// LUMI PLAYS THE SYNTH (js/midihub.js + js/rig.js; what the MODX's keys play: js/modx.js): on EVERY page since 3.0 a
// LUMI's keys play the synth on the MIDI page's output like the synth's own keys, by the one switch App.rig.keys
// (soundLAB | Synth | Both), and soundLAB's own piano stays quiet for the keys that went to the synth. Since 2.7 each
// note goes to the channel of every Part with Keyboard Control on (the MODX's Multi mode gives Part N channel N only;
// the MODX filters by range, mute and Scene), MPE channels fold into them, the hold pedal, bends only with Key Bend on
// (3.5: a slide all the way is a full turn of the pitch wheel, or as far as picked; Scale Lock glides them to scale notes); slide
// (CC 74) and press never reach it.
// The MODX is tests/fake-modx.js with six Parts like his ERY-BUDDY: Part 3's Keyboard Control off, Part 1 asleep,
// Part 5 bends 12 half steps, the others 2. Checks: a MODX that has not said anything yet = channels 1-8; then it is
// read without opening its page; notes + releases, MPE fold, what is held back, Key Bend, every page, a key held while
// the page changes, a release follows its press when the Parts change, another sound, another synth = channel 1, the
// switch in its three places (one store), Thru on = still one note per Part, the MODX's own keys never loop back, a key
// split still routes, the band on the MODX Wave page = the LUMI's two octaves, moving it (arrows, keys, drag) moves the
// LUMI's notes on the MODX by whole octaves; nothing reaches the LUMI, no errors.
const { chromium } = require('playwright');
const path = require('path');
const env = require('./env');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }
const J = JSON.stringify;
// the channels (0-based) of the Parts with Keyboard Control on: 1, 2, 4, 5, 6
const KEYS = [0, 1, 3, 4, 5], ALL = [0, 1, 2, 3, 4, 5, 6, 7];
const fan = (st, n, v, chs) => (chs || KEYS).map(c => (st + c) + ' ' + n + ' ' + v);

(async () => {
  const browser = await chromium.launch({ executablePath: env.CHROMIUM, args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
  await ctx.addInitScript({ path: path.join(__dirname, 'fake-modx.js') });
  await ctx.addInitScript(() => {
    ['help.seen', 'help.done', 'qz.landed', 'midi.wanted'].forEach(k => localStorage.setItem('guitarlab.' + k, 'true'));
    const put = (k, v) => localStorage.setItem('guitarlab.' + k, JSON.stringify(v));
    put('lights.on', false); put('midi.outputId', 'output-1'); put('midihub.profile', 'yamaha'); put('app.lastTab.gear', 'liveset');
    const M = FakeModx.create({ name: 'Fake Buddy', parts: [{ name: 'One', mute: true }, { name: 'Two' }, { name: 'Three', keys: 0 }, { name: 'Four' }, { name: 'Five', bend: 12 }, { name: 'Six' }] });
    // __hush: it says who it is, but not (yet) what its sound is
    const take = M.take; window.__hush = true; M.take = b => window.__hush && b[0] === 0xF0 && b[1] === 0x43 ? [] : take(b);
    FakeModx.plug(M, { ports: ['MODX-1', 'LUMI Keys BLOCK', 'JUNO-DS'], out: 'MODX-1', in: 'MODX-1', lag: 1 });
    window.__to = n => window.__by[n] = window.__by[n] || [];
    window.__fromModx = bytes => __in('MODX-1', bytes);
    window.__fromLumi = bytes => __in('LUMI Keys BLOCK', bytes);
    window.__wait = (ms) => new Promise(r => setTimeout(r, ms));
    window.__q = (s) => document.querySelector(s);
    window.__clear = () => { ['MODX-1', 'LUMI Keys BLOCK', 'JUNO-DS'].forEach(n => { __to(n).length = 0; }); };
    // the musical messages the synth got (notes, bends, pressure, CCs but the panic / cleanup ones)
    window.__got = () => __to('MODX-1').filter(b => b[0] >= 0x80 && b[0] < 0xF0 && !((b[0] & 0xF0) === 0xB0 && [120, 123].includes(b[1]))).map(b => b.join(' '));
    window.__play = async (bytes, ms) => { __fromLumi(bytes); await __wait(ms || 40); };
  });
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(env.GEAR_URL);
  await page.waitForFunction(() => window.App && App.midi && App.midi.ready && App.midi.hasOutput && App.active === 'liveset' && App.rig.settled);

  console.log('# the MODX has not said what its sound is: channels 1-8; then it is read, on any page');
  const z = await page.evaluate(async () => {
    await App.rig.settled(); await __wait(60);
    const o = { parts: App.modx.keyParts(), at: App.active };
    __clear(); await __play([0x90, 60, 100]); await __play([0x80, 60, 40]); o.first = __got();
    __hush = false; o.took = await __till(() => Array.isArray(App.modx.keyParts()), 12000); o.keyParts = App.modx.keyParts();
    o.known = App.modx.parts().map(p => p.p + (p.mute ? 'm' : '')).join(); o.via = App.modx.via;
    __clear(); await __play([0x90, 62, 90]); await __play([0x80, 62, 0]); o.next = __got();
    return o;
  });
  ok(z.parts === 'all' && z.at === 'liveset', 'while the MODX says nothing of its sound, the LUMI aims at every keyboard Part (1-8): ' + J(z.parts));
  ok(J(z.first) === J(fan(144, 60, 100, ALL).concat(fan(128, 60, 40, ALL))), 'so a key goes to channels 1-8 (the MODX sorts out which Parts sound): ' + J(z.first));
  ok(z.took > 0 && z.via === null && J(z.keyParts) === J([1, 2, 4, 5, 6]), 'it is read on the Live sets page, its own page never opened; Parts with Keyboard Control on = 1, 2, 4, 5, 6: ' + J([z.keyParts, z.known, z.took + ' ms']));
  ok(J(z.next) === J(fan(144, 62, 90).concat(fan(128, 62, 0))), 'after that a key goes to exactly those Parts\u2019 channels (the sleeping Part 1 too, Part 3 not): ' + J(z.next));

  console.log('# the MODX Wave page: the LUMI plays every Part the MODX\u2019s own keys play');
  const a = await page.evaluate(async () => {
    App.switchTo('modxwave'); const read = await __till(() => App.modx.state() === 'ready', 20000);
    const o = { read, heard: App.midi.inputsHeard.map(p => p.name), on: SLMidiHub.api.lumiPlays() };
    __clear();
    await __play([0x90, 60, 100]); o.on1 = __got();
    __clear(); await __play([0x80, 60, 40]); o.off1 = __got();
    __clear(); await __play([0x92, 62, 90]); await __play([0x93, 66, 80]); o.mpeOn = __got();
    __clear(); await __play([0x82, 62, 0]); o.mpeOff = __got(); await __play([0x83, 66, 0]);
    __clear(); await __play([0xB2, 74, 50]); await __play([0xD2, 70]); await __play([0xA2, 62, 30]); await __play([0xB2, 1, 64]); o.heldBack = __got();
    __clear(); await __play([0xB0, 64, 127]); await __play([0xB0, 64, 0]); o.pedal = __got();
    o.lumiOut = __to('LUMI Keys BLOCK').filter(b => b[0] < 0xF0);
    return o;
  });
  ok(a.read > 0 && a.heard.slice(0, 2).join('|') === 'MODX-1|LUMI Keys BLOCK', 'the page read the whole sound, both keyboards are heard: ' + J(a.heard));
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
    App.midi.setBendOn(true); __clear();
    await __play([0x93, 65, 80]); await __play([0xE3, 0x2b, 0x41]); o.on = __got();     // a slide all the way (8192 + 171: one key)
    await __play([0xE3, 0, 0x40]); __clear(); App.lumiTouch.set('slide', { n: 5 }); await __play([0xE3, 0x2b, 0x41]); o.n5 = __got();   // Bend strength: 5 half steps
    o.now5 = [1, 2, 4, 5, 6].map(n => App.modx.bendRange(n).up); __clear(); App.lumiTouch.set('slide', { n: null }); await __wait(60); o.home = __got();
    await __play([0xE3, 0, 0x40]); await __play([0x83, 65, 0]);
    // a slid key let go without its bend coming back (a LUMI need not send it): the next key
    // starts in tune; a key still held keeps its bend when another key goes down
    await __play([0x93, 65, 80]); await __play([0xE3, 0x2b, 0x41]); await __play([0x83, 65, 0]);
    __clear(); await __play([0x94, 67, 80]); o.fresh = __got(); await __play([0x84, 67, 0]);
    await __play([0x93, 65, 80]); await __play([0xE3, 0x2b, 0x41]);
    __clear(); await __play([0xE4, 0, 0x40]); await __play([0x94, 67, 80]); o.keep = __got();
    await __play([0x84, 67, 0]); await __play([0xE3, 0, 0x40]); await __play([0x83, 65, 0]);
    App.midi.setBendOn(false); await __wait(60);
    o.ranges = [1, 2, 4, 5, 6].map(n => App.modx.bendRange(n));
    return o;
  });
  // 3.5: like the MODX's own pitch wheel: every Part gets the same number and bends as far as its sound says (his Parts
  // +/-2, the patched Part 5 +/-12), or all of them as far as picked: told once before the bend, put back with "auto".
  const at = (s, up) => Math.max(0, Math.min(16383, Math.round(8192 + s / up * 8191)));
  const full = KEYS.map(c => (224 + c) + ' 127 127'), told = n => KEYS.map(c => [[101, 0], [100, 0], [6, n(c)], [101, 127], [100, 127]].map(x => (176 + c) + ' ' + x.join(' '))).reduce((a, x) => a.concat(x), []);
  ok(J(b.off) === J(fan(144, 64, 80)), 'Key Bend off: the note plays, the bend does not: ' + J(b.off));
  ok(J(b.ranges) === J([1, 2, 4, 5, 6].map(n => ({ up: n === 5 ? 12 : 2, down: n === 5 ? -12 : -2, on: true }))), 'each Part\u2019s own bend range is read from the MODX: ' + J(b.ranges));
  ok(J(b.on) === J(fan(144, 65, 80).concat(full)), 'Key Bend on: a slide all the way is a full turn of the pitch wheel, on every keyboard Part: ' + J(b.on));
  ok(J(b.n5) === J(told(() => 5).concat(full)) && J(b.now5) === J([5, 5, 5, 5, 5]), '5 half steps picked: each of them is told so right before the bend: ' + J(b.n5));
  ok(J(b.home) === J(told(c => c === 4 ? 12 : 2)), 'auto again: each gets its sound\u2019s own number back: ' + J(b.home));
  ok(J(b.fresh) === J(KEYS.map(c => (224 + c) + ' 0 64').concat(fan(144, 67, 80))), 'a bent key let go without its bend coming back: the next key starts in tune (the bend goes first): ' + J(b.fresh));
  ok(J(b.keep) === J(fan(144, 67, 80)), 'a bent key still held keeps its bend when another key goes down (no bend is sent: the Parts have it): ' + J(b.keep));

  console.log('# Scale Lock (2.7.5): the LUMI\u2019s bend skips notes outside the scale and glides to the next scale note');
  const sl = await page.evaluate(async () => {
    const o = {}, bends = () => { const m = {}; __got().map(x => x.split(' ').map(Number)).filter(a => (a[0] & 0xF0) === 0xE0).forEach(a => (m[a[0] & 15] = m[a[0] & 15] || []).push((a[2] << 7) | a[1])); return m; };
    const key = (root, scale) => { App.store.set('fb.root', root); App.store.set('fb.scale', scale); App.emit('fb:set', { source: 't', root, scale, mode: 1 }); };
    App.midi.setBendOn(true); App.lumiTouch.set('slide', { m: 0.5 }); key(0, 'major'); App.scaleLock.set(true); await __wait(40);
    // a finger that is s half steps on its way, of the 2 a full slide is here (the straight line of js/lumitouch.js, backwards)
    const slid = s => { const v = 8192 + Math.round((0.08 + 0.92 * s / 2) * App.lumiTouch.reach * 0.97 * 8192); return [0xE2, v & 127, v >> 7]; };
    await __play([0x92, 60, 90]);                                   // C on the LUMI's channel 3
    __clear(); await __play(slid(1), 300); o.up = bends();     // a half step: C# is not in C major
    __clear(); await __play([0xE2, 0, 0x40], 300); o.back = bends();
    // held near the line between two notes (a 0.15 half-step band each side of it): 0.55 of
    // a half step stays on C, 0.70 goes to D, back to 0.45 stays on D, 0.30 goes home to C
    __clear(); await __play(slid(0.55), 200); o.h55 = bends();
    __clear(); await __play(slid(0.70), 300); o.h70 = bends();
    __clear(); await __play(slid(0.45), 200); o.h45 = bends();
    __clear(); await __play(slid(0.30), 300); o.h30 = bends();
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
    const mark = __to('MODX-1').length; await __wait(200);
    o.after = __to('MODX-1').slice(mark).filter(b => (b[0] & 0xF0) === 0xE0 && !(b[1] === 0 && b[2] === 64));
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
    // the one switch (My gear, the MIDI page): Both = the synth and soundLAB; soundLAB = nothing goes to the synth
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
  ok(J(c.held) === J(fan(144, 67, 99)) && J(c.release) === J(fan(128, 67, 0)), 'a key held on the MODX Wave page is released on the MODX after leaving: ' + J([c.held, c.release]));
  const A69 = J(fan(144, 69, 99).concat(fan(128, 69, 0)));
  ok(J(c.helix) === A69 && J(c.quiz) === A69 && J(c.piano) === A69, '3.0: the LUMI plays the MODX on EVERY page (Helix, Exercises, Piano), each key once per Part: ' + J([c.helix.length, c.quiz.length, c.piano.length]));
  ok(c.quiet.join() === 'true,true', 'and soundLAB\u2019s own piano stays quiet for those keys (no doubled sound): ' + J(c.quiet));
  ok(J(c.both) === A69 && c.bothQuiet.join() === 'false', 'the LUMI plays Both: the synth gets the key and soundLAB sounds it too: ' + J([c.both.length, c.bothQuiet]));
  ok(c.app.length === 0 && c.appQuiet.join() === 'false' && c.appStore === false, 'the LUMI plays soundLAB: nothing goes to the synth, soundLAB sounds it (the old setting is kept in step): ' + J([c.app, c.appQuiet, c.appStore]));
  ok(J(c.live) === J(fan(144, 70, 99).concat(fan(128, 70, 0))), 'on Live it does: ' + J(c.live));
  ok(J(c.hub) === J(fan(144, 71, 99).concat(fan(128, 71, 0))) && c.hubBox === 'synth', 'on the Hub it does, and its “LUMI plays” picker says Synth: ' + J([c.hub.length, c.hubBox]));

  console.log('# a release follows its press; a program change; another synth');
  const r = await page.evaluate(async () => {
    App.switchTo('modxwave'); await __till(() => App.modx.state() === 'ready' && App.modx.fresh(), 20000);
    const o = {}, K2 = 0x310000 | 1 << 8 | 23;               // Part 2's Keyboard Control
    __clear(); await __play([0x90, 74, 90]); o.press = __got();
    __modx.do(__modx.turn(K2, 0)); await __till(() => App.modx.keyParts().indexOf(2) < 0, 3000);      // the Parts change while the key is down
    __clear(); await __play([0x80, 74, 0]); o.release = __got();
    __clear(); await __play([0x90, 76, 90]); await __play([0x80, 76, 0]); o.after = __got();
    App.switchTo('songs'); await __wait(120);
    __hush = true; __modx.do(__modx.pick(4)); await __wait(40);            // another sound, picked on the MODX itself: two Parts, both on the keys
    o.stale = App.modx.keyParts();
    __clear(); await __play([0x90, 77, 90]); await __play([0x80, 77, 0]); o.during = __got();
    __hush = false; o.took = await __till(() => Array.isArray(App.modx.keyParts()), 12000); o.now = App.modx.keyParts();
    __clear(); await __play([0x90, 79, 90]); await __play([0x80, 79, 0]); o.reread = __got();
    SLMidiHub.api.set('outId', 'output-2'); await __wait(60);
    o.junoParts = App.modx.keyParts();
    __clear(); await __play([0x90, 81, 90]); await __play([0x80, 81, 0]); o.juno = __to('JUNO-DS').filter(b => b[0] < 0xF0).map(b => b.join(' ')); o.junoModx = __got();
    SLMidiHub.api.set('outId', null); await __wait(60);
    o.backOut = SLMidiHub.outId;
    return o;
  });
  const NO2 = [0, 3, 4, 5];
  ok(J(r.press) === J(fan(144, 74, 90)) && J(r.release) === J(fan(128, 74, 0)), 'a key\u2019s release goes to the channels its press went to, even when the Parts change meanwhile: ' + J([r.press, r.release]));
  ok(J(r.after) === J(fan(144, 76, 90, NO2).concat(fan(128, 76, 0, NO2))), 'the next key follows the new map (Part 2 off): ' + J(r.after));
  ok(r.stale === 'all' && J(r.during) === J(fan(144, 77, 90, ALL).concat(fan(128, 77, 0, ALL))), 'another sound was picked on the MODX and it has not said what it is: a key goes to 1-8: ' + J([r.stale, r.during]));
  ok(J(r.now) === '[1,2]' && J(r.reread) === J(fan(144, 79, 90, [0, 1]).concat(fan(128, 79, 0, [0, 1]))), 'then that is read, on the Songs page, and the keys go to its two Parts: ' + J([r.now, r.reread, r.took + ' ms']));
  ok(r.junoParts === null && J(r.juno) === J(['144 81 90', '128 81 0']) && r.junoModx.length === 0, 'another synth on the Hub\u2019s output: channel 1 only, as before: ' + J([r.junoParts, r.juno, r.junoModx]));
  ok(r.backOut === 'output-0', 'the output is back on the MODX: ' + J(r.backOut));

  console.log('# Thru on: still one note; the MODX\u2019s own keys never come back');
  const d = await page.evaluate(async () => {
    const o = {};
    SLMidiHub.api.set('thru', true); await __wait(50);
    __clear(); await __play([0x92, 72, 90]); await __play([0x82, 72, 0]); o.thru = __got();
    SLMidiHub.api.set('thru', false); await __wait(50);
    __clear(); __fromModx([0x90, 60, 90]); __fromModx([0x80, 60, 0]); await __wait(60); o.modx = __got();
    return o;
  });
  ok(J(d.thru) === J(fan(144, 72, 90, [0, 1]).concat(fan(128, 72, 0, [0, 1]))), 'with Thru on the LUMI key still goes once per Part: ' + J(d.thru));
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

  console.log('# the MODX Wave page: the band on its keys');
  const f = await page.evaluate(async () => {
    App.switchTo('modxwave'); await __till(() => App.modx.state() === 'ready' && App.modx.fresh(), 20000); await __wait(300);
    const band = __q('#mw-lumi'), pill = __q('#mw-pill'), tag = () => pill.querySelector('b').textContent.replace(/\s+/g, ' ').trim();
    // where a key is drawn: the white keys share the strip's width, 52 of them from A0
    const kb = __q('#mw-kbd').getBoundingClientRect(), white = n => { let w = 0; for (let i = 21; i < n; i++) if (![1, 3, 6, 8, 10].includes(i % 12)) w++; return w; };
    window.__x = n => kb.left + white(n) * kb.width / 52;
    const box = el => { const r = el.getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right) }; };
    const o = { range: App.midi.range(), shown: !band.hidden && !pill.hidden, tag: tag(), label: band.getAttribute('aria-label') + ': ' + band.getAttribute('aria-valuetext'), box: box(band) };
    o.want = [__x(o.range.lo), __x(o.range.hi + 1)].map(Math.round);
    // the LUMI's octave buttons move its notes: the first note above the window moves it (the painter says so at once)
    App.midi.learnRange(o.range.hi + 5); await __wait(150);
    o.range2 = App.midi.range(); o.tag2 = tag(); o.box2 = box(band); o.want2 = [__x(o.range2.lo), __x(o.range2.hi + 1)].map(Math.round);
    App.midi.learnRange(o.range.lo); await __wait(150); o.tag3 = tag();
    // the one switch (My gear, the MIDI page): soundLAB = no notes to the synth, no band
    SLMidiHub.api.lumiPlays(false); await __wait(100); o.off = band.hidden && pill.hidden; o.store = App.store.get('midihub.lumiPlays', null); o.hub = __q('#mh-keys').value;
    __clear(); await __play([0x90, 60, 90]); await __play([0x80, 60, 0]); o.offNotes = __got();
    SLMidiHub.api.lumiPlays(true); await __wait(100); o.on = !band.hidden;
    __clear(); await __play([0x90, 60, 90]); await __play([0x80, 60, 0]); o.onNotes = __got();
    return o;
  });
  const near = (b, w) => Math.abs(b.l - w[0]) <= 3 && Math.abs(b.r - w[1]) <= 3, TWO = [0, 1];
  ok(f.shown && f.range.lumi && f.range.keys === 24 && f.tag === 'LUMI C2 to B3' && near(f.box, f.want), 'the band lies over the LUMI\u2019s 24 keys and names them like the MODX does (middle C = C3): ' + J([f.tag, f.label, f.box, f.want]));
  ok(f.range2.lo === f.range.lo + 12 && f.tag2 === 'LUMI C3 to B4' && near(f.box2, f.want2) && f.tag3 === 'LUMI C2 to B3', 'its octave buttons slide the band, and back: ' + J([f.tag2, f.box2, f.want2, f.tag3]));
  ok(f.off && f.store === false && f.hub === 'app' && f.offNotes.length === 0, 'the LUMI set to soundLAB: no band, no notes to the MODX, the MIDI page says soundLAB too: ' + J([f.off, f.hub, f.offNotes]));
  ok(f.on && J(f.onNotes) === J(fan(144, 60, 90, TWO).concat(fan(128, 60, 0, TWO))), 'set to Synth again: band and notes are back: ' + J(f.onNotes));

  console.log('# moving the band (2.8.3): drag its name, its arrows or the arrow keys move the LUMI an octave at a time');
  const mv = await page.evaluate(async () => {
    const band = __q('#mw-lumi'), pill = __q('#mw-pill'), tag = () => pill.querySelector('b').textContent.replace(/\s+/g, ' ').trim();
    const down = pill.querySelector('[data-lumi="-1"]'), up = pill.querySelector('[data-lumi="1"]');
    const o = { range: App.midi.range(), role: band.getAttribute('role'), now0: band.getAttribute('aria-valuenow'), room: SLMidiHub.api.lumiShiftRoom() };
    down.click(); await __wait(120);
    o.downTag = tag(); o.downStore = App.store.get('midihub.lumiOct', null); o.downL = Math.round(band.getBoundingClientRect().left); o.downX = Math.round(__x(o.range.lo - 12));
    __clear(); await __play([0x90, 60, 90]); await __play([0x80, 60, 0]); o.downNotes = __got();
    // a key held while the band moves: its release goes where its press went
    __clear(); await __play([0x90, 62, 90]); up.click(); up.click(); await __wait(100); o.upTag = tag();
    await __play([0x80, 62, 0]); await __play([0x90, 62, 91]); await __play([0x80, 62, 0]); o.heldNotes = __got();
    // the arrow keys on the band; Home / End = as far as it goes; its arrows grey out at the ends
    band.focus();
    const key = k => band.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
    key('ArrowLeft'); await __wait(60); o.keyLeft = tag();
    key('End'); await __wait(60); o.endTag = tag(); o.upOff = up.disabled; o.endNow = band.getAttribute('aria-valuenow');
    key('Home'); await __wait(60); o.homeTag = tag(); o.downOff = down.disabled;
    // drag its name: under half an octave of keys = stays, past it = the next C; back the other way
    SLMidiHub.api.lumiShift(0); await __wait(120);
    const name = pill.querySelector('b'), oct = __q('#mw-kbd').clientWidth * 7 / 52, b0 = name.getBoundingClientRect(), x = b0.left + b0.width / 2, y = b0.top + b0.height / 2;
    const pe = (type, cx) => name.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'mouse', clientX: cx, clientY: y, bubbles: true, cancelable: true, button: 0 }));
    pe('pointerdown', x); pe('pointermove', x + oct * 0.4); await __wait(40); o.drag04 = tag();
    pe('pointermove', x + oct * 1.1); await __wait(40); o.drag11 = tag();
    pe('pointermove', x - oct * 1.6); await __wait(40); o.dragM16 = tag();
    pe('pointerup', x - oct * 1.6); await __wait(60); o.dragStore = App.store.get('midihub.lumiOct', null);
    SLMidiHub.api.lumiShift(0); await __wait(120); o.backTag = tag();
    return o;
  });
  ok(mv.role === 'slider' && mv.now0 === '0' && J(mv.room) === J({ min: -4, max: 4 }), 'the band is a slider, at 0, and can go 4 octaves either way from C2: ' + J([mv.role, mv.now0, mv.room]));
  ok(mv.downTag === 'LUMI C1 to B2' && mv.downStore === -1 && Math.abs(mv.downL - mv.downX) <= 3, 'its left arrow moves it an octave down, onto C1 (kept): ' + J([mv.downTag, mv.downStore, mv.downL, mv.downX]));
  ok(J(mv.downNotes) === J(fan(144, 48, 90, TWO).concat(fan(128, 48, 0, TWO))), 'the LUMI’s C3 key now plays C2 on the MODX: ' + J(mv.downNotes));
  ok(mv.upTag === 'LUMI C3 to B4' && J(mv.heldNotes) === J(fan(144, 50, 90, TWO).concat(fan(128, 50, 0, TWO), fan(144, 74, 91, TWO), fan(128, 74, 0, TWO))),
    'a key held while the band moves is let go where it sounded; the next press plays in the new octave: ' + J([mv.upTag, mv.heldNotes]));
  ok(mv.keyLeft === 'LUMI C2 to B3' && mv.endTag === 'LUMI C6 to B7' && mv.endNow === '4' && mv.upOff && mv.homeTag === 'LUMI C-2 to B-1' && mv.downOff,
    'the arrow keys move it an octave, End / Home as far as it goes, and the arrow there greys out: ' + J([mv.keyLeft, mv.endTag, mv.homeTag, mv.upOff, mv.downOff]));
  ok(mv.drag04 === 'LUMI C2 to B3' && mv.drag11 === 'LUMI C3 to B4' && mv.dragM16 === 'LUMI C0 to B1' && mv.dragStore === -2 && mv.backTag === 'LUMI C2 to B3',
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
  ok(oc.on === 2 && oc.off === 2 && oc.again === 2, 'both keys of an octave let go on the synth, and the key plays again after the next move: ' + J(oc));

  console.log('# the LUMI\u2019s ports and the page');
  ok(errs.length === 0, 'no page errors: ' + J(errs));
  await browser.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
