// Keyboard lights + the app-wide Help level, against a simulated ROLI LUMI
// (a fake Web MIDI access that records every byte sent): one engine for all
// pages, the note-message path (the LUMI painter's fallback and what other LED
// keyboards get; the painter itself: tests/lumi-painter.test.js - switched
// off here with lights.painter false), never a setting sent to a LUMI, tonic / guide / reveal lights by
// Help level, the keyboard's octave range followed from played notes, pads
// owning the keybed, lights off, a non-LUMI keyboard, the control center.
// a LUMI lit by note messages gets C major in EVERY octave (2.4.2): MIDI 0-127 = 75 keys
const CMAJ_ALL = 75;
const { chromium } = require('playwright');
const env = require('./env');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }

async function newPage(browser, name, seed) {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 } });
  await ctx.addInitScript(([name, seed]) => {
    ['help.seen', 'help.done', 'qz.landed', 'midi.wanted'].forEach(k => localStorage.setItem('guitarlab.' + k, 'true'));
    // these checks pin the CLASSIC look (scale lit + white note to play);
    // LUMI Display (the v0.79 default) has its own suite: lumidisplay
    localStorage.setItem('guitarlab.lights.display', 'false');
    localStorage.setItem('guitarlab.lights.painter', 'false'); // the note-message engine (the painter has its own suite)
    for (const k in seed) localStorage.setItem('guitarlab.' + k, JSON.stringify(seed[k]));
    window.__sent = [];
    const inp = { id: 'in1', name, onmidimessage: null };
    const out = { id: 'out1', name, state: 'connected', send: b => window.__sent.push(Array.from(b)) };
    window.__in = inp;
    window.__out = out;
    const access = { inputs: new Map([['in1', inp]]), outputs: new Map([['out1', out]]), sysexEnabled: true, onstatechange: null };
    window.__access = access;
    navigator.requestMIDIAccess = () => Promise.resolve(access);
    // what the keybed shows: replay note on/off; the old LUMI setting frames
    // (benob/LUMI-lights config: F0 00 21 10 77 <id> 10 ...) must never be sent:
    // one of them ("night mode") really switched the LUMI's stored mode
    window.__litAll = () => { const l = {}; window.__sent.forEach(b => { if (b[0] === 0x90) l[b[1]] = b[2]; else if (b[0] === 0x80) delete l[b[1]]; }); return l; };
    window.__lit = () => { const a = window.__litAll(), m = window.App && App.midi; if (!m || !m.range) return a; const r = m.range(), inWin = k => +k >= r.lo && +k <= r.hi; if (Array.isArray(a)) return a.filter(inWin); const o = {}; for (const k in a) if (inWin(k)) o[k] = a[k]; return o; }; // the LUMI's playing window: a LUMI lit by note messages gets every octave (2.4.2)
    window.__cfg = () => window.__sent.filter(b => b[0] === 0xf0 && b[1] === 0 && b[2] === 0x21 && b[3] === 0x10 && b[4] === 0x77 && b[6] === 0x10).length;
    window.__play = (n) => { inp.onmidimessage({ data: new Uint8Array([0x90, n, 100]) }); inp.onmidimessage({ data: new Uint8Array([0x80, n, 0]) }); };
  }, [name, seed || {}]);
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(env.URL);
  await page.waitForFunction(() => window.App && App.midi && App.midi.ready && App.midi.hasOutput && App.active === 'quiz');
  return { ctx, page, errs };
}
const keys = o => Object.keys(o).map(Number).sort((a, b) => a - b);

(async () => {
  const browser = await chromium.launch({ executablePath: env.CHROMIUM, args: ['--autoplay-policy=no-user-gesture-required'] });
  let { ctx, page, errs } = await newPage(browser, 'LUMI Keys BLOCK');

  console.log('# a LUMI, Help level by Help level');
  const lv = await page.evaluate(() => {
    App.emit('fb:set', { source: 't', root: 0, scale: 'major', mode: 1 });
    const out = { lumi: App.midi.lumi, on: App.midi.lightsOn, range: App.midi.range() };
    for (const h of [4, 3, 2, 1, 0]) { App.help.set(h); const l = __lit(); out[h] = { cfg: __cfg(), lit: Object.keys(l).map(Number).sort((a, b) => a - b), vel: l }; }
    out.chip = App.midi.lumiColor('#6ea8fe');
    return out;
  });
  ok(lv.lumi && lv.on && lv.range.lo === 48 && lv.range.keys === 24, 'LUMI detected by name, lights on, 24 keys from C3: ' + JSON.stringify(lv.range));
  // C major in C3-B4, default palette -> the LUMI's own color table (velocity = color)
  const deg = { 0: 5, 2: 19, 4: 37, 5: 62, 7: 96, 9: 111, 11: 125 }; // ROYGBIV (2.4.1)
  const colorsOk = l => l.lit.length === 14 && l.lit.every(m => deg[m % 12] === l.vel[m]);
  ok(lv[4].cfg === 0 && colorsOk(lv[4]), 'Full: every scale key in its own degree color (velocity = palette index), no setting sent to the LUMI: ' + JSON.stringify(lv[4].vel));
  ok(lv[3].cfg === 0 && colorsOk(lv[3]), 'Colors: the same per-key coloration');
  ok(lv.chip === '#439af5', 'the sheet shows the LUMI color each screen color becomes: ' + lv.chip);
  ok(lv[2].cfg === 0 && lv[2].lit.join() === '48,60' && lv[1].lit.join() === '48,60' && lv[1].vel[48] === 5, 'Target / Tonic: only the home keys, in the home color: ' + lv[1].lit);
  ok(lv[0].cfg === 0 && lv[0].lit.length === 0, 'None: nothing lit');

  console.log('# sole LUMI Display master + scale lock (the clef dropdown)');
  const led = await page.evaluate(() => {
    const o = {}, b = () => document.getElementById('cx-led');
    App.help.set(1); // Untouched legacy settings still show only home keys.
    App.switchTo('fretboard'); App.ctx(true);
    o.before = { enabled: App.midi.displayEnabled, pressed: b().getAttribute('aria-pressed'), n: Object.keys(__lit()).length };
    b().click();
    o.off = { enabled: App.midi.displayEnabled, n: Object.keys(__lit()).length, lumi: __cfg(), pressed: b().getAttribute('aria-pressed') };
    // The historical advanced preference cannot override the sole master.
    App.midi.setLightsOn(true);
    o.advancedCannotEnable = !App.midi.displayEnabled && Object.keys(__lit()).length === 0;
    b().click(); App.help.set(0);
    o.on = { enabled: App.midi.displayEnabled, n: Object.keys(__lit()).length, lumi: __cfg(), pressed: b().getAttribute('aria-pressed'), connected: App.midi.displayState.connected };
    b().click();
    o.offAgain = { enabled: App.midi.displayEnabled, n: Object.keys(__lit()).length, pressed: b().getAttribute('aria-pressed') };
    // Isolate the older Help/guide-color compatibility checks below. Master
    // persistence and every explicit ON/OFF combination have their own suite.
    App.store.set('lights.displayEnabled', null);
    App.store.set('lights.outputId', null); // legacy selected-output behavior, separate from persisted-master tests
    App.midi.guide(null, null); App.midi.setLightsOn(true); App.help.set(4);
    return o;
  });
  ok(led.before.enabled && led.before.pressed === 'true' && led.before.n === 2, 'legacy Tonic layout remains enabled and the master truthfully reads On: ' + JSON.stringify(led.before));
  ok(!led.off.enabled && led.off.n === 0 && led.off.lumi === 0 && led.off.pressed === 'false', 'LUMI Display Off darkens the keyboard, without sending the LUMI a setting: ' + JSON.stringify(led.off));
  ok(led.advancedCannotEnable, 'advanced legacy lighting preference cannot override the master Off state');
  ok(led.on.enabled && led.on.n === 14 && led.on.lumi === 0 && led.on.pressed === 'true' && led.on.connected, 'explicit master On shows the selected scale even at Help None: ' + JSON.stringify(led.on));
  ok(!led.offAgain.enabled && led.offAgain.n === 0 && led.offAgain.pressed === 'false', 'the same authoritative master turns all owned scale lights off again');
  const lock = await page.evaluate(() => {
    const seen = [], o = {};
    App.on('midi:note', d => seen.push((d.on ? (d.blocked ? 'x' : '+') : '-') + d.midi));
    App.switchTo('fretboard'); // C major
    document.getElementById('cx-lock').click();
    o.state = { on: App.scaleLock.on, active: App.scaleLock.active, cls: document.documentElement.classList.contains('scale-locked'),
      note: document.getElementById('cx-tnote').textContent, pressed: document.getElementById('cx-lock').getAttribute('aria-pressed') };
    __play(61); __play(62); // C# is out of C major, D is in
    o.locked = seen.join(); seen.length = 0;
    App.switchTo('quiz'); __play(61);
    o.quiz = seen.join(); o.quizActive = App.scaleLock.active; seen.length = 0;
    App.switchTo('piano');
    let inputs = 0; App.on('note:input', d => { if (d.on) inputs++; });
    const k = document.querySelector('#pn-svg .pn-key[data-midi="61"]');
    k.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    document.querySelector('#pn-svg .pn-key[data-midi="62"]').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    o.touch = inputs; o.dim = getComputedStyle(k).filter;
    App.switchTo('shed'); seen.length = 0; __play(61);
    o.shed = seen.join(); seen.length = 0;
    App.switchTo('songs'); o.songs = App.scaleLock.active;
    App.switchTo('piano');
    document.getElementById('cx-lock').click();
    __play(61); o.after = seen.join(); o.off = !App.scaleLock.on && !document.documentElement.classList.contains('scale-locked');
    return o;
  });
  ok(lock.state.on && lock.state.active && lock.state.cls && lock.state.pressed === 'true' && /Only C Major pitched notes play/.test(lock.state.note), 'Scale lock on globally: ' + JSON.stringify(lock.state));
  ok(lock.locked === 'x61,-61,+62,-62', 'blocked incoming notes remain visible for grading with paired offs; allowed notes remain playable: ' + lock.locked);
  ok(lock.quiz === 'x61,-61' && lock.quizActive, 'Exercises retain blocked answers for grading while their sound stays locked: ' + lock.quiz);
  ok(lock.touch === 1 && /brightness/.test(lock.dim), 'on-screen keys outside the scale are dimmed and do not play: ' + JSON.stringify([lock.touch, lock.dim]));
  ok(lock.off && lock.after.endsWith('+61,-61'), 'unlocked: every note plays again: ' + lock.after);
  ok(lock.shed === 'x61,-61' && lock.songs === true, 'Woodshed and Songs share the global pitched-note lock: ' + JSON.stringify([lock.shed, lock.songs]));
  const studio = await page.evaluate(async () => {
    const wait = ms => new Promise(r => setTimeout(r, ms));
    App.scaleLock.set(true);
    App.switchTo('tracks'); await wait(900); // the studio wipe
    const o = { space: App.space, melodic: App.scaleLock.active };
    let drums = DAW.engine.tracks.find(t => t.kind === 'drums'), temp = false;
    if (!drums) { drums = { id: 'test-drums', kind: 'drums' }; DAW.engine.tracks.push(drums); temp = true; }
    App.store.set('st.armed', drums.id); o.drums = App.scaleLock.active; App.store.set('st.armed', null);
    if (temp) DAW.engine.tracks.splice(DAW.engine.tracks.indexOf(drums), 1);
    App.scaleLock.set(false);
    App.switchTo('ideas'); await wait(150);
    const b = document.getElementById('sd-retro');
    if (b) b.click();
    await wait(50);
    const t = document.getElementById('sd-toast');
    o.toast = t ? t.textContent : null; o.toastShown = !!t && t.getBoundingClientRect().height > 0;
    App.switchTo('quiz'); await wait(900);
    return o;
  });
  ok(studio.space === 'studio' && studio.melodic && studio.drums === true, 'Studio: arming drums does not unlock other pitched tracks; drum voice factories are exempt explicitly: ' + JSON.stringify(studio));
  ok(studio.toast && studio.toastShown, 'Ideas page messages show in a toast while the clef dropdown is tucked away: ' + studio.toast);
  const col = await page.evaluate(() => {
    App.help.set(4); const from = __sent.length; App.store.set('lights.bright', 40); App.midi.repaint();
    const sent = __sent.slice(from);
    return { sysex: sent.filter(b => b[0] === 0xf0).length, notes: sent.filter(b => b[0] === 0x90).length };
  });
  ok(col.sysex === 0 && col.notes === CMAJ_ALL, 'a repaint re-sends the key colors and never a setting (brightness is not set on the LUMI): ' + JSON.stringify(col));

  console.log('# guide lights obey the Help level');
  const gd = await page.evaluate(() => {
    const o = {};
    for (const h of [4, 2, 1]) { App.help.set(h); App.midi.guide(64, 65); o[h] = __lit(); }
    App.midi.guide(null, null); o.clear = __lit();
    return o;
  });
  ok(gd[4][64] === 37 && gd[4][65] === 62 && gd[4][60] === 5, 'Full: the note to play in its mapped pitch color, the next one blinking in its color, the rest of the scale stays colored');
  ok(gd[2][64] === 37 && !gd[2][65], 'Target: only the note to play');
  ok(!gd[1][64] && keys(gd[1]).join() === '48,60', 'Tonic: no guide, home keys only');
  const blink = await page.evaluate(async () => { App.help.set(4); App.midi.guide(64, 65); const a = __lit()[65]; await new Promise(r => setTimeout(r, 350)); const b = __lit()[65]; App.midi.guide(null, null); App.help.set(1); return [a, b]; });
  ok(blink[0] === 62 && blink[1] === undefined, 'the next note really blinks (color, off): ' + JSON.stringify(blink));
  ok(keys(gd.clear).join() === '48,60', 'guide cleared, the layout stays');

  console.log('# the octave buttons are followed');
  const oc = await page.evaluate(() => {
    let ev = null; App.on('midi:range', r => { ev = r; });
    App.help.set(2);
    App.switchTo('piano');
    App.keys.setHand('right');
    __play(30);                      // LUMI octave-down twice, then a key: the app follows
    App.midi.guide(64, null);
    const o = { ev, lit: Object.keys(__lit()).map(Number).sort((a, b) => a - b), label: (document.querySelector('.pn-rangel') || {}).textContent, handDown: App.keys.hand() };
    __play(70);                      // back up
    o.back = App.midi.range();
    o.handUp = App.keys.hand();
    o.stored = JSON.parse(localStorage.getItem('guitarlab.midi.rangeLo'));
    App.store.set('lights.octHand', false); // 'Octave only': the hand stays put
    __play(30); o.handOff = App.keys.hand(); o.offLo = App.midi.range().lo;
    __play(70); App.store.set('lights.octHand', true);
    App.midi.guide(null, null);
    return o;
  });
  ok(oc.handDown === 'left' && oc.handUp === 'right', 'LUMI octave buttons switch the hand: below C3 = left, back up = right: ' + oc.handDown + '/' + oc.handUp);
  ok(oc.handOff === 'right' && oc.offLo === 24, 'Octave only: the range still follows, the hand does not: ' + oc.handOff + ' @' + oc.offLo);
  ok(oc.ev && oc.ev.lo === 24 && oc.ev.hi === 47, 'playing below the range shifts it by octaves: ' + JSON.stringify(oc.ev));
  ok(oc.lit.join() === '24,36,40', 'tonic + guide lights move to the new octave (E4 guide -> E2): ' + oc.lit);
  ok(/LUMI C1–B2/.test(oc.label || ''), 'the Keys page marks the keys the LUMI covers: ' + oc.label);
  ok(oc.back.lo === 48 && oc.stored === 48, 'and follows it back up (remembered)');

  console.log('# Exercises, Pads, lights off');
  const ex = await page.evaluate(async () => {
    App.help.set(2);
    App.switchTo('quiz');
    SLQuiz.start('notes/nat/treble/3');                        // play the note you see
    const o = { q: SLQuiz.q.kind, during: Object.keys(__lit()).map(Number), mode: __cfg(), targets: SLQuiz.lumiTargets().map(n => App.midi.fold(n)) };
    const want = SLQuiz.q.pc, wrong = (want + 1) % 12;
    __play(60 + wrong);
    o.reveal = Object.keys(__lit()).map(Number).filter(m => m % 12 === want).length;
    o.revealOnly = Object.keys(__lit()).map(Number).every(m => m % 12 === want);
    App.help.set(1); App.midi.reveal([want], 500);
    o.noRevealAtTonic = Object.keys(__lit()).length;
    SLQuiz.tab && document.getElementById('qz-back') && document.getElementById('qz-back').click();
    await new Promise(r => setTimeout(r, 50));
    o.after = Object.keys(__lit()).map(Number).sort((a, b) => a - b).join();
    return o;
  });
  ok(ex.q === 'single' && ex.mode === 0 && ex.during.length === 1 && ex.during.join() === ex.targets.join(), 'an Exercises question shows only its structured target; unrelated scale keys remain dark');
  ok(ex.reveal === 2 && ex.revealOnly, 'after you play, the right note lights in both octaves (Help: Target)');
  ok(ex.noRevealAtTonic === 0, 'at Tonic and below the answer is not shown');
  ok(ex.after === '48,60', 'back on the path, the layout returns: ' + ex.after);
  const pd = await page.evaluate(async () => {
    App.help.set(4);
    __sent.length = 0;
    App.switchTo('pads');
    const o = { mode: __cfg(), lit: Object.keys(__lit()).length };
    const before = Object.keys(__lit()).join();
    App.emit('fb:set', { source: 't', root: 2, scale: 'major' });       // the engine keeps out while pads own the keys
    o.noScale = Object.keys(__lit()).join() === before;
    App.switchTo('piano');
    o.back = __cfg();
    o.backLit = Object.keys(__lit()).length;
    App.midi.setLightsOn(false);
    o.offMode = __cfg();
    __sent.length = 0;
    App.emit('fb:set', { source: 't', root: 7, scale: 'major' });
    App.midi.guide(60, 62);
    o.offSent = __sent.length;
    o.offNoteOns = __sent.filter(b => (b[0] & 0xf0) === 0x90 && b[2] > 0).length;
    App.midi.setLightsOn(true);
    o.onMode = __cfg();
    o.onLit = Object.keys(__lit()).length;
    App.midi.guide(null, null); // do not leak this test's blinking guide into later recovery checks
    return o;
  });
  ok(pd.mode === 0 && pd.lit === 8 && pd.noScale, 'Pads own the keybed: only its 8 pad keys lit, no scale pushes meanwhile, no LUMI setting');
  ok(pd.back === 0 && pd.backLit > 8, 'leaving Pads hands the keybed back to the app: ' + pd.backLit);
  ok(pd.offNoteOns === 0 && pd.onMode === 0 && pd.offMode === 0 && pd.onLit > 0, 'lighting off sends no new note-ons and no LUMI setting, and On repaints');

  console.log('# control center');
  const cc = await page.evaluate(() => {
    App.switchTo('lights');
    const o = { open: App.sheet === 'lights', status: document.querySelector('.lc-status').textContent };
    document.querySelector('[data-lchelp="3"]').click();
    o.level = App.help.level();
    o.keysSeg = document.querySelector('#pn-assist .active').textContent;
    o.desc = document.querySelector('.lc-desc').textContent;
    App.keys.setAssist(0);
    o.mirror = document.querySelector('.lc-help .active').textContent;
    document.querySelector('[data-lctype="0"]').click();
    o.other = App.midi.lumi;
    document.querySelector('[data-lctype=""]').click();
    o.auto = App.midi.lumi;
    o.octDef = (document.querySelector('[data-lcoct].active') || {}).textContent;
    document.querySelector('[data-lcoct="0"]').click();
    o.octOff = App.store.get('lights.octHand', true);
    document.querySelector('[data-lcoct="1"]').click();
    o.octOn = App.store.get('lights.octHand', false);
    return o;
  });
  ok(cc.octDef === 'Switch hands' && cc.octOff === false && cc.octOn === true, 'octave keys: Switch hands by default, Octave only turns it off');
  ok(cc.open && /ROLI LUMI · playing C3–B4/.test(cc.status), 'Lights & help opens over the page with the keyboard status: ' + cc.status);
  ok(cc.level === 3 && cc.keysSeg === 'Colors' && /scale in color/.test(cc.desc), 'one Help level: set in the sheet, the Keys page follows');
  ok(cc.mirror === 'None', 'and set on the Keys page, the sheet follows');
  ok(cc.other === false && cc.auto === true, 'keyboard type: Other / Auto (detected)');
  console.log('# pitch bend: off by default, on in Settings');
  const pb = await page.evaluate(() => {
    const got = []; App.on('midi:bend', d => got.push(d));
    const bend = () => __in.onmidimessage({ data: new Uint8Array([0xe0, 0x00, 0x60]) }); // +0.5 of the range
    const o = { def: App.midi.bendOn };
    bend(); o.offCount = got.length;
    App.switchTo('settings');
    o.offActive = document.querySelector('#set-midi-bend .active').textContent;
    document.querySelector('#set-midi-bend [data-bend="12"]').click();
    bend(); o.on = got.slice(-1)[0];
    o.stored = JSON.parse(localStorage.getItem('guitarlab.midi.bendOn'));
    got.length = 0;
    document.querySelector('#set-midi-bend [data-bend="0"]').click();
    o.reset = got.length === 16 && got.every(d => d.semis === 0);
    got.length = 0; bend(); o.offAgain = got.length;
    App.switchTo('quiz');
    return o;
  });
  ok(pb.def === false && pb.offCount === 0 && pb.offActive === 'Off', 'pitch bend is off by default: a LUMI wiggle bends nothing');
  ok(pb.on && pb.on.semis === 6 && pb.stored === true, 'turned on in Settings (±12): bends arrive: ' + JSON.stringify(pb.on));
  ok(pb.reset && pb.offAgain === 0, 'turned off again: held bends released, new ones ignored');

  console.log('# reconnecting and re-sending the physical keybed');
  const recovery = await page.evaluate(() => {
    App.switchTo('piano');
    App.midi.guide(null, null);
    App.help.set(4);
    App.emit('fb:set', { source: 't', root: 0, scale: 'major', mode: 1 });
    App.switchTo('lights');
    __sent.length = 0;
    document.getElementById('lc-resend').click();
    const result = { resendNotes: __sent.filter(message => message[0] === 0x90).length };
    App.midi.setLightsOn(false);
    __sent.length = 0;
    document.getElementById('lc-resend').click();
    result.offNotes = __sent.filter(message => message[0] === 0x90).length;
    App.midi.setLightsOn(true);
    const replacementMessages = [];
    const replacement = { id: 'out2', name: 'LUMI Keys BLOCK', state: 'connected', send: message => replacementMessages.push(Array.from(message)) };
    __access.outputs.set(replacement.id, replacement);
    __sent.length = 0;
    App.midi.setOutput(replacement.id);
    result.oldOffs = __sent.filter(message => message[0] === 0x80).length;
    result.selectedNotes = replacementMessages.filter(message => message[0] === 0x90).length;
    __access.outputs.delete('out1');
    const synthMessages = [];
    __access.outputs.set('synth', { id: 'synth', name: 'Microsoft GS Wavetable Synth', state: 'connected', send: message => synthMessages.push(Array.from(message)) });
    App.store.set('midi.lumi', true);
    replacement.state = 'disconnected';
    replacementMessages.length = 0;
    __access.onstatechange();
    result.disconnected = !App.midi.hasOutput;
    result.disconnectedMessages = replacementMessages.length;
    __access.outputs.delete(replacement.id);
    __access.onstatechange();
    result.removedSelected = !App.midi.hasOutput;
    result.synthMessages = synthMessages.length;
    result.preferredOutput = App.store.get('midi.outputId', null);
    replacement.state = 'connected';
    __access.outputs.set(replacement.id, replacement);
    __access.onstatechange();
    result.reconnectNotes = replacementMessages.filter(message => message[0] === 0x90).length;
    const reopenedMessages = [];
    const reopened = { id: replacement.id, name: replacement.name, state: 'connected', send: message => reopenedMessages.push(Array.from(message)) };
    __access.outputs.set(reopened.id, reopened);
    __access.onstatechange();
    result.reopenedNotes = reopenedMessages.filter(message => message[0] === 0x90).length;
    window.__out = reopened;
    return result;
  });
  ok(recovery.resendNotes === CMAJ_ALL, 'Re-send restores every C-major key colors even when the cached layout is unchanged');
  ok(recovery.offNotes === 0, 'Re-send leaves app lighting off when it is disabled');
  ok(recovery.oldOffs === CMAJ_ALL && recovery.selectedNotes === CMAJ_ALL, 'switching outputs clears the old device and lights the new device');
  ok(recovery.disconnected && recovery.disconnectedMessages === 0, 'a disconnected output is unavailable and receives no lighting commands');
  ok(recovery.removedSelected && recovery.synthMessages === 0 && recovery.preferredOutput === 'out2', 'the missing selected LUMI keeps its preference and never routes lighting to an available GS synthesizer');
  ok(recovery.reconnectNotes === CMAJ_ALL, 'the same output object reconnects with all key colors restored');
  ok(recovery.reopenedNotes === CMAJ_ALL, 'a replacement output object with the same port ID gets a fresh layout');

  const padsRecovery = await page.evaluate(() => {
    App.switchTo('pads');
    const messages = [];
    const replacement = { id: __out.id, name: __out.name, state: 'connected', send: message => messages.push(Array.from(message)) };
    __access.outputs.set(replacement.id, replacement);
    __access.onstatechange();
    const result = { reconnectNotes: messages.filter(message => message[0] === 0x90).map(message => message[1]).sort((left, right) => left - right) };
    messages.length = 0;
    App.midi.repaint();
    result.resendNotes = messages.filter(message => message[0] === 0x90).map(message => message[1]).sort((left, right) => left - right);
    window.__out = replacement;
    App.switchTo('piano');
    return result;
  });
  ok(padsRecovery.reconnectNotes.length === 8 && new Set(padsRecovery.reconnectNotes).size === 8, 'Pads restores its eight keys after reconnecting without the scale layout taking ownership');
  ok(padsRecovery.resendNotes.join() === padsRecovery.reconnectNotes.join(), 'Re-send restores the same eight Pads keys without adding scale notes');

  const failedSends = await page.evaluate(() => {
    const messages = [], attempts = [];
    let failedNote = null, failedOff = null, failSysex = true;
    const replacement = { id: __out.id, name: __out.name, state: 'connected', send: message => {
      const bytes = Array.from(message);
      attempts.push(bytes);
      if (bytes[0] === 0x90 && failedNote === null) {
        failedNote = bytes[1];
        throw new Error('Temporary note-on failure');
      }
      if (bytes[0] === 0x80 && failedOff === null) {
        failedOff = bytes[1];
        throw new Error('Temporary note-off failure');
      }
      if (bytes[0] === 0xf0 && failSysex) {
        failSysex = false;
        throw new Error('Temporary SysEx failure');
      }
      messages.push(bytes);
    } };
    __access.outputs.set(replacement.id, replacement);
    __access.onstatechange();
    const result = { failedNote, initialNotes: messages.filter(message => message[0] === 0x90).length };
    messages.length = 0;
    App.emit('help:level', {});
    result.retriedNotes = messages.filter(message => message[0] === 0x90).map(message => message[1]);
    result.retriedSysex = messages.filter(message => message[0] === 0xf0).length;
    App.help.set(1);
    result.failedOff = failedOff;
    attempts.length = 0;
    App.emit('help:level', {});
    result.retriedOffs = attempts.filter(message => message[0] === 0x80).map(message => message[1]);
    window.__out = replacement;
    return result;
  });
  ok(failedSends.initialNotes === CMAJ_ALL - 1 && failedSends.retriedNotes.join() === String(failedSends.failedNote), 'a failed note-on is retried by the next ordinary layout update instead of being cached as lit');
  ok(failedSends.retriedSysex === 0, 'no LUMI setting is ever sent, so there is nothing to retry');
  ok(failedSends.retriedOffs.join() === String(failedSends.failedOff), 'a failed note-off remains pending and is retried on the next layout update');
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await ctx.close();

  console.log('# a non-LUMI LED keyboard');
  ({ ctx, page, errs } = await newPage(browser, 'Launchkey 49'));
  const gk = await page.evaluate(() => {
    App.emit('fb:set', { source: 't', root: 0, scale: 'major', mode: 1 });
    App.help.set(4);
    const o = { lumi: App.midi.lumi, offByDefault: Object.keys(__lit()).length === 0 && !App.midi.lightsOn, sysex: __sent.filter(b => b[0] === 0xf0).length };
    App.midi.setLightsOn(true);
    const lit = __lit();
    o.scaleKeys = Object.keys(lit).map(Number).every(m => [0, 2, 4, 5, 7, 9, 11].includes(m % 12)) && Object.keys(lit).length > 20;
    o.rootBright = lit[60] === 127 && lit[64] === 100 && lit[62] === 72;
    return o;
  });
  ok(gk.lumi === false && gk.offByDefault && gk.sysex === 0, 'other keyboards: no SysEx, lights off until you turn them on (a synth there would play them)');
  ok(gk.scaleKeys && gk.rootBright, 'turned on: the scale keys lit, home brightest, chord tones next');
  ok(errs.length === 0, 'no page errors (generic)');
  await ctx.close();

  console.log('# the Android app bridge (window.SoundLabMidi, same protocol as iOS)');
  {
    const ctx2 = await browser.newContext({ viewport: { width: 1200, height: 900 } });
    await ctx2.addInitScript(() => {
      ['help.seen', 'help.done', 'qz.landed', 'midi.wanted'].forEach(k => localStorage.setItem('guitarlab.' + k, 'true'));
      window.__posts = [];
      window.GuitarLabHost = { shellVersion: () => '0.75.0', setKeepScreenOn: () => {} };
      window.SoundLabMidi = { post: j => {
        const m = JSON.parse(j); window.__posts.push(m);
        if (m.cmd === 'init') setTimeout(() => window.__glMIDI.onports({ inputs: [{ id: 7, name: 'LUMI Keys BLOCK' }], outputs: [{ id: 7, name: 'LUMI Keys BLOCK' }] }), 0);
        if (m.cmd === 'bluetooth') setTimeout(() => window.__glMIDI.onstatus('Connected: LUMI Keys BLOCK'), 0);
      } };
    });
    const p2 = await ctx2.newPage(), e2 = [];
    p2.on('pageerror', e => e2.push(e.message));
    await p2.goto(env.URL);
    await p2.waitForFunction(() => window.App && App.midi && App.midi.hasOutput && App.active === 'quiz');
    const an = await p2.evaluate(async () => {
      const o = { platform: App.midi.platform, native: App.midi.native, lumi: App.midi.lumi, cmds: __posts.map(m => m.cmd) };
      o.setOut = (__posts.find(m => m.cmd === 'setOutput') || {}).id;
      o.sends = __posts.filter(m => m.cmd === 'send').length;
      o.sysex = __posts.some(m => m.cmd === 'send' && m.data[0] === 0xf0);
      o.notes = __posts.some(m => m.cmd === 'send' && m.data[0] === 0x90);
      let got = null; App.on('midi:note', d => { if (d.on) got = d.midi; });
      window.__glMIDI.onmidi(7, [0x90, 62, 100, 0x80, 62, 0]);      // a packed packet, like the bridge sends
      o.got = got;
      App.switchTo('lights');
      document.getElementById('lc-bt').click();
      await new Promise(r => setTimeout(r, 30));
      o.bt = __posts.some(m => m.cmd === 'bluetooth');
      o.status = [...document.querySelectorAll('#panel-lights p')].map(p => p.textContent).join(' | ');
      return o;
    });
    ok(an.platform === 'android' && an.native && an.lumi, 'the APK bridge is picked up as a native MIDI backend: ' + JSON.stringify(an).slice(0, 120));
    ok(an.cmds[0] === 'init' && an.setOut === 7, 'it starts the bridge and picks the LUMI as the output');
    ok(!an.sysex && an.notes, 'lights go out through the bridge as per-key note messages, no LUMI setting: ' + an.sends + ' sends');
    ok(an.got === 62, 'notes from the keyboard arrive as midi:note (packed packets split)');
    ok(an.bt && /Connected: LUMI/.test(an.status), 'Find a Bluetooth keyboard asks the bridge and shows its progress: ' + an.status.slice(0, 120));
    const bridgeRecovery = await p2.evaluate(() => {
      App.switchTo('piano');
      App.help.set(4);
      App.emit('fb:set', { source: 't', root: 0, scale: 'major', mode: 1 });
      App.midi.setOutput(7);
      __posts.length = 0;
      window.__glMIDI.onports({ inputs: [], outputs: [{ id: 99, name: 'Microsoft GS Wavetable Synth' }] });
      const result = { disconnected: !App.midi.hasOutput };
      result.otherOutput = __posts.some(message => message.cmd === 'setOutput' && message.id === 99);
      result.preferredOutput = App.store.get('midi.outputId', null);
      __posts.length = 0;
      window.__glMIDI.onports({ inputs: [{ id: 7, name: 'LUMI Keys BLOCK' }], outputs: [{ id: 7, name: 'LUMI Keys BLOCK' }] });
      result.notes = __posts.filter(message => message.cmd === 'send' && message.data[0] === 0x90).length;
      return result;
    });
    ok(bridgeRecovery.disconnected && bridgeRecovery.notes === CMAJ_ALL, 'the native MIDI bridge restores the scale after removing and reconnecting the same output ID');
    ok(!bridgeRecovery.otherOutput && bridgeRecovery.preferredOutput === 7, 'the native bridge also keeps its selected output instead of switching to a synthesizer');
    ok(e2.length === 0, 'no page errors (android bridge)');
    await ctx2.close();
  }

  await browser.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
