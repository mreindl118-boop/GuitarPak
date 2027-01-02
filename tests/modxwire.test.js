// js/modx-wire.js, the pure part, in Node: what may go out to the MODX, reading a sound one setting at a time, pulls
// with their read-back, Undo and Compare per Scene, loads, waves, and the talk with the MODX Wave app. Against the
// made-up MODX of tests/fake-modx.js on a clock of its own (no waiting, the same on every machine).
const path = require('path');
const W = require(path.join(__dirname, '..', 'js', 'modx-wire.js'));
const Fake = require('./fake-modx.js');

let bad = 0;
function check(ok, text, extra) { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + text + (ok || extra === undefined ? '' : ': ' + JSON.stringify(extra))); }

// one bench: the engine, the hands and a MODX on a cable (9 ms there and back, as measured)
function bench(o) {
  o = o || {};
  const b = { t: 1000, sent: [], notes: [], calls: [], wire: [], port: { id: 'out3', name: 'MIDIOUT3 (U6MIDI Pro)' }, modx: Fake.create(o) };
  b.io = {
    now: () => b.t, route: () => b.port, wake: () => { },
    changed: (w) => { if (w === 'note') b.notes.push(b.E.note.text); b.calls.push(w); },
    send: (m) => { if (o.broken) return false; b.sent.push(m); b.modx.take(m).forEach((a) => b.wire.push([b.t + (o.lag || 9), a])); return true; },
    nameOf: (no) => (b.own || {})[no] || '', learn: (no, n) => { (b.own = b.own || {})[no] = n; },
    soundChanged: () => { b.calls.push('soundChanged'); b.H.newSound(); }, partLoaded: (p) => { b.calls.push('partLoaded' + p); b.H.newPart(p); },
    partSwapped: (p) => { b.calls.push('partSwapped' + p); b.H.newPart(p); }, touched: () => b.calls.push('touched')
  };
  b.E = W.engine(b.io);
  b.H = W.hands(b.E, { now: b.io.now, changed: () => { }, dropped: (g, why) => b.calls.push('dropped ' + g.join() + ' ' + why) });
  // let the time run: ms, or until test() is true
  b.run = (ms, test) => {
    const end = b.t + ms; let next = b.t;
    while (b.t < end) {
      b.wire.filter((w) => w[0] <= b.t).forEach((w) => { b.wire.splice(b.wire.indexOf(w), 1); b.E.message(w[1]); next = b.t; });
      if (b.t >= next) { const n = b.E.step(); next = n < 0 ? b.t + 50 : b.t + Math.max(1, n); }
      if (test && test()) return true;
      b.t++;
    }
    return !test;
  };
  b.fromModx = (list) => { list.forEach((m) => b.wire.push([b.t + 1, m])); };
  b.ready = () => b.run(60000, () => b.E.state === 'ready' && b.E.fresh());
  b.start = () => { b.E.start(); return b.ready(); };
  b.quiet = () => b.run(5000, () => { const q = b.E.queue(); return !q.writes && !q.check && !q.asked && !q.reads; });
  b.log = () => b.modx.log.splice(0).join(' | ');
  return b;
}
const K = (id, p) => W.keyOf(W.BY[id], p || 0);

(function () {
  // ---- what may go out
  check(W.ONES.length === 36 && W.WHOLES.length === 19 && W.LIST.every((c) => W.LIST.filter((d) => d.id === c.id).length === 1), '55 settings, every id once', [W.ONES.length, W.WHOLES.length]);
  const ids = 'volume pan cutoff resonance attack decay sustain release reverb variation pitch dryLevel filterAttack filterDecay filterSustain filterRelease filterDepth glide glideTime monoPoly motionSeq arpeggio keyboard fromNote toNote low mid high partKnob1 partKnob8 superKnob mainVolume reverbLevel variationLvl arpeggioAll motionAll mainLow mainLowMid mainMid mainHighMid mainHigh knob1 knob8'.split(' ');
  check(ids.every((i) => W.BY[i]), 'the ids are the MODX Wave app\'s own', ids.filter((i) => !W.BY[i]));
  check(W.changeBytes(K('cutoff', 2), 80).map((x) => x.toString(16)).join(' ') === 'f0 43 10 7f 1c 7 31 2 50 50 f7', 'a change of the third Part\'s Cutoff is the Data List\'s bytes');
  check(W.askBytes(K('superKnob')).join() === [0xF0, 0x43, 0x30, 0x7F, 0x1C, 7, 0x30, 0x4B, 0, 0xF7].join(), 'a question is one address, no value');
  check(W.changeBytes(W.SCENE, 3).join() === '176,92,48' && W.changeBytes(W.SUPER, 100).join() === '176,95,100', 'a Scene goes as CC 92, the Super Knob as CC 95');
  let strays = 0, n = 0;
  for (let hi = 0; hi < 128; hi += 1) for (let mid = 0; mid < 128; mid += 1) for (let lo = 0; lo < 128; lo += 1) {
    const k = hi << 16 | mid << 8 | lo; if (!W.allowed(k, 1) && !W.allowed(k, 64)) continue;
    n++; if (hi !== 0x30 && hi !== 0x31 && hi !== 0x36 && hi !== 0x41) strays++;
  }
  check(strays === 0 && n < 2620, 'nothing outside the sound itself may go out (' + n + ' addresses of 2 million)', [strays, n]);
  check(!W.allowed(K('cutoff'), 128) && !W.allowed(K('pitch'), 20) && !W.allowed(K('pan'), 0) && !W.allowed(0x000000, 1) && !W.allowed(W.SCENE, 8) && !W.allowed(K('volume'), 3.5), 'a value outside its own range never goes out');
  check(W.canLoad(1) && !W.canLoad(0) && !W.canLoad(2228, -1) && W.canLoad(W.OWN + 32 * 128, -1) && !W.canLoad(W.OWN + 31 * 128 + 127, -1) && !W.canLoad(W.OWN + 37 * 128, -1) && !W.canLoad(W.OWN + 32 * 128, 2), 'loads: the 2,227 factory sounds, and User 1-5 as a whole sound only');
  check(JSON.stringify(W.loadBytes(130, -1)) === '[[176,0,64],[176,32,1],[192,1]]' && JSON.stringify(W.loadBytes(1896, 3)) === '[[179,0,63],[179,32,14],[195,103]]', 'a load is bank and program: channel 1 for the whole sound, the Part\'s own channel for one Part');

  // ---- finding it and reading it
  const a = bench(), E = a.E, H = a.H;
  a.run(500); check(a.sent.length === 0, 'nothing is asked before a page wants to see it');
  const t0 = a.t; check(a.start(), 'the whole sound is read'); const secs = (a.t - t0) / 1000;
  check(secs < 12 && a.sent.every((m) => m[0] === 0xF0 && (m[2] & 0xF0) === 0x30), 'in ' + secs.toFixed(1) + ' s, with questions only: nothing is changed by reading', secs);
  check(E.name() === 'Made Up One' && H.parts().join() === '0,1,2' && E.partName(1) === 'Soft Keys' && E.scene() === 0, 'its name, its Parts and its Scene', [E.name(), H.parts(), E.scene()]);
  check(E.raw(K('volume', 0)) === 90 && E.raw(K('toNote', 0)) === 54 && E.raw(K('fromNote', 1)) === 55 && E.raw(K('superKnob')) === 64, 'every setting has its value');
  check(E.raw(W.partKey(1, 32)) === 66 && E.raw(W.partKey(1, 33)) === 62, 'the bend range of a Part is read too (the LUMI needs it)');
  check(a.calls.indexOf('soundChanged') < 0, 'the first read is no change of sound');
  const q0 = E.questions; a.run(6000); check(E.questions > q0 && E.state === 'ready' && E.fresh(), 'afterwards it looks every few seconds whether it is still the same sound');
  check(E.questions - q0 < 140, 'and only at the names, the Scene and the Super Knob', E.questions - q0);

  // ---- a pull: the newest value only, read back
  a.quiet(); a.log(); a.notes.length = 0;
  check(H.grab('a', [W.BY.cutoff], -1), 'the hand takes the line');
  for (let i = 1; i <= 60; i++) { H.by('a', [i / 2]); a.run(5); }
  H.drop('a'); a.quiet();
  const l1 = a.log().split(' | ');
  check([0, 1, 2].every((p) => a.modx.val(K('cutoff', p)) === 94), 'a pull over the whole sound moves the Cutoff of every Part', [0, 1, 2].map((p) => a.modx.val(K('cutoff', p))));
  check(l1.length < 100 && l1.every((x) => /^31 0[012] 50=/.test(x)), 'only the newest value of a setting goes out (' + l1.length + ' changes for 60 steps of the hand)', l1.length);
  check(a.notes.indexOf('Checked on the MODX') >= 0 && a.notes.indexOf('The MODX kept its own value') < 0, 'and every change is read back', a.notes);
  H.grab('b', [W.BY.volume, W.BY.pan], 1); H.by('b', [500, -500]); H.drop('b'); a.quiet();
  check(a.modx.val(K('volume', 1)) === 127 && a.modx.val(K('pan', 1)) === 1 && a.modx.val(K('volume', 0)) === 90, 'a pull stops at the end of its range, and moves only its own Part');

  // ---- Undo: one pull = one step
  check(H.steps() === 2 && H.canUndo() && H.unsaved(), 'two pulls are two steps', H.steps());
  H.undo(); a.quiet(); check(a.modx.val(K('volume', 1)) === 102 && a.modx.val(K('pan', 1)) === 64 && a.modx.val(K('cutoff', 0)) === 94, 'Undo takes the last pull back, both of its settings');
  H.undo(); a.quiet(); check([0, 1, 2].every((p) => a.modx.val(K('cutoff', p)) === 64) && !H.canUndo() && !H.unsaved(), 'and the one before; then nothing is left to undo');
  H.turn(W.BY.reverb, 0, 1); H.turn(W.BY.reverb, 0, 1); a.run(300); H.turn(W.BY.reverb, 0, 1); const one = H.steps(); a.run(1200); H.turn(W.BY.reverb, 0, 1);
  check(one === 1 && H.steps() === 2, 'quick turns on one setting are one step, a later one is the next', [one, H.steps()]);
  H.put(W.BY.reverb, 0, 99); a.quiet(); check(a.modx.val(K('reverb', 0)) === 99, 'a setting can be put on a value');
  H.putBack(W.BY.reverb, 0); a.quiet(); check(a.modx.val(K('reverb', 0)) === 40 && !H.canUndo(), 'one setting back where it was');

  // ---- Compare
  H.grab('c', [W.BY.release], 0); H.by('c', [20]); H.drop('c'); a.quiet();
  H.compare(); a.quiet(); check(a.modx.val(K('release', 0)) === 64 && H.comparing(), 'Compare plays the sound before the changes');
  check(!H.grab('d', [W.BY.release], 0) && /before/.test(H.why()) && !H.turn(W.BY.release, 0, 1), 'and nothing can be moved while it does', H.why());
  H.compare(); a.quiet(); check(a.modx.val(K('release', 0)) === 84 && !H.comparing(), 'a second press brings the changes back');

  // ---- Scenes: a step goes back in the Scene it was made in
  a.log(); check(H.scene(1) && !E.fresh(), 'another Scene: nothing can be moved until its values are read');
  check(!H.grab('e', [W.BY.cutoff], 0), 'not even by a hand that is quick'); a.ready();
  check(E.scene() === 1 && /SCENE 2/.test(a.log()) && !H.canUndo(), 'in Scene 2 there is nothing to undo yet');
  H.grab('e', [W.BY.cutoff], 0); H.by('e', [10]); H.drop('e'); a.quiet(); check(H.canUndo(), 'a pull there can be undone there');
  H.scene(0); a.ready(); H.undo(); a.quiet(); check(a.modx.val(K('release', 0)) === 64 && a.modx.val(K('cutoff', 0)) === 74, 'back in Scene 1, Undo takes back what was done in Scene 1');
  a.fromModx(a.modx.scene(5)); a.run(1500); a.ready(); check(E.scene() === 4, 'a Scene picked on the MODX itself is followed');
  a.modx.put(W.SCENE, 2); a.run(4000); a.ready(); check(E.scene() === 2, 'also when the MODX says nothing about it');

  // ---- the MODX turns by itself
  a.quiet(); a.calls.length = 0; a.fromModx(a.modx.turn(K('volume', 0), 33)); a.run(20);
  check(E.raw(K('volume', 0)) === 33 && a.calls.indexOf('touched') >= 0, 'a knob turned on the MODX shows at once and counts as a change there');
  a.fromModx([[0xB0, 95, 12]]); a.run(20); check(E.raw(W.SUPER) === 12, 'and so does its Super Knob');
  a.run(300, () => E.fresh()); a.calls.length = 0; a.fromModx(a.modx.pick(7)); a.run(300); check(!E.fresh() && !H.turn(W.BY.volume, 0, 1), 'another sound picked on the MODX: hands off until it is read');
  a.run(1000); a.ready(); check(E.name() === 'Sound 7' && a.calls.indexOf('soundChanged') >= 0 && !H.canUndo(), 'then the new sound is there, with no old Undo', [E.name(), H.canUndo()]);

  // ---- loads
  const names = []; names[1895] = 'Init Normal (AWM2)'; names[29] = 'Thirty'; names[39] = 'Forty';
  const b = bench({ names: names }); b.start(); b.log(); b.notes.length = 0;
  b.H.turn(W.BY.volume, 0, 5); b.quiet(); b.log();
  check(b.E.load(30, 'Thirty', -1), 'a sound of the list'); b.run(100); check(!b.E.known && b.E.loading(), 'is on its way'); b.ready();
  check(b.E.name() === 'Thirty' && b.notes.indexOf('Loaded Thirty') >= 0 && b.log() === 'LOAD 30' && !b.H.unsaved(), 'and proved by the name read back', [b.E.name(), b.notes]);
  b.notes.length = 0; b.E.load(30, 'Thirty', -1); b.run(100); b.ready(); check(b.notes.indexOf('Thirty is loaded') >= 0, 'the same sound again is no fault', b.notes);
  b.modx.opts.names = []; b.notes.length = 0; b.E.load(41, 'Somebody Else', -1); b.run(100); b.ready(); check(b.notes.some((x) => /instead/.test(x)) && b.E.note.bad, 'another sound than the one asked for is said', b.notes);
  b.modx.opts.names = names; b.notes.length = 0; const freeAt = [0, 1, 2, 3, 4, 5, 6, 7].filter((p) => !b.E.exists(p))[0];
  b.log(); b.E.load(1896, 'Init Normal (AWM2)', freeAt); b.run(100); b.ready(); b.quiet(); b.ready();
  check(b.E.partName(freeAt) === 'Init Normal (AWM2)' && b.modx.val(W.partKey(freeAt, W.SWITCH)) === 1 && b.modx.val(W.partKey(freeAt, W.KEYB)) === 1, 'a sound into a free Part: switched on and played by the keys', [b.E.partName(freeAt), b.log()]);
  check(b.calls.indexOf('partLoaded' + freeAt) >= 0 && b.H.unsaved(), 'and the sound now has changes that are not stored');
  const own = W.OWN + 32 * 128 + 4; b.notes.length = 0; b.E.load(own, '', -1); b.run(100); b.ready(); check(b.own && b.own[own] === 'My Sound 5' && b.notes.indexOf('Loaded My Sound 5') >= 0, 'an own sound: its name is learned by loading it', [b.own, b.notes]);
  const c = bench({ single: true }); c.start(); c.notes.length = 0; c.E.load(5, 'Five', 3); c.run(100); c.ready(); check(c.notes.some((x) => /Multi/.test(x)) && c.E.note.bad, 'a MODX that takes no sound per Part says what to set', c.notes);

  // ---- what a Scene keeps, and the raw waves
  const d = bench(); d.start(); d.E.wantScenes(); d.quiet(); d.H.grab('a', [W.BY.cutoff], 0); d.H.by('a', [-30]); d.H.drop('a'); d.quiet(); d.log();
  check(d.H.keepScene(6), 'a Scene keeps the shape'); d.quiet(); const kept = d.log();
  check(d.modx.val(W.scenePartKey(6, 0, 6)) === 34 && d.modx.val(W.sceneKey(6, 6)) === 1 && !/^31|\| 31/.test(kept), 'its memory holds the new Cutoff, the sound itself is not moved', kept.slice(0, 200));
  d.H.undo(); d.quiet(); check(d.modx.val(W.scenePartKey(6, 0, 6)) === 64 && d.modx.val(W.sceneKey(6, 6)) === 0, 'and Undo empties it again');
  check(d.E.wavesOf(0) === 0, 'waves are not known before they are asked'); d.E.wantWaves(0); d.quiet(); d.E.wantWaves(0); d.quiet(); d.E.wantWaves(2); d.run(5000);
  check(d.E.wavesOf(0) === 1 && d.E.wavesOf(2) === -1 && d.H.elements(0).join() === '0,1', 'a sampled Part shows its waves, an FM or drum Part has none', [d.E.wavesOf(0), d.E.wavesOf(2), d.H.elements(0)]);
  d.log(); check(d.H.putWave(0, 2125), 'a Saw instead'); d.quiet(); check(d.modx.val(W.elemKey(0, 0, 3)) === 2125 && d.modx.val(W.elemKey(1, 0, 3)) === 2125 && d.modx.val(W.elemKey(2, 0, 3)) === 22 && d.H.wavesMoved(0), 'goes into every Element that sounds, as one two-byte number', d.log());
  d.H.ownWave(0); d.quiet(); check(d.modx.val(W.elemKey(0, 0, 3)) === 20 && d.modx.val(W.elemKey(1, 0, 3)) === 21 && !d.H.wavesMoved(0), 'and its own waves come back');
  d.H.mute(1, true); d.quiet(); check(d.modx.val(W.partKey(1, W.MUTE)) === 1 && d.H.keys(W.BY.cutoff, -1).length === 2, 'a sleeping Part is left out of a pull over the whole sound');
  d.H.takeOut(1); d.quiet(); check(d.H.parts().join() === '0,2', 'a Part taken out is gone'); d.H.undo(); d.quiet(); check(d.H.parts().join() === '0,1,2', 'and Undo brings it back');

  // ---- trouble
  const e = bench({ deaf: true }); e.E.start(); e.run(3000); check(e.E.state === 'silent' && !e.E.known && e.sent.length === 3, 'a MODX that says nothing: three questions, then a rest', [e.E.state, e.sent.length]);
  const f = bench(); f.start(); f.modx.opts.deaf = true; f.H.turn(W.BY.volume, 0, 1); f.run(12000); check(f.E.state === 'silent' && !f.H.turn(W.BY.volume, 0, 1), 'switched off in the middle: hands off'); f.modx.opts.deaf = false; f.run(12000); check(f.E.state === 'ready', 'and found again by itself');
  const g = bench({ keeps: [K('cutoff', 0)] }); g.start(); g.notes.length = 0; g.H.turn(W.BY.cutoff, 0, 9); g.quiet(); check(g.notes.indexOf('The MODX kept its own value') >= 0 && g.E.raw(K('cutoff', 0)) === 64, 'a value the MODX does not take is said, and the screen shows the MODX\'s', g.notes);
  g.notes.length = 0; g.H.grab('k', [W.BY.cutoff], -1); g.H.by('k', [9]); g.H.drop('k'); g.quiet(); check(g.modx.val(K('cutoff', 2)) === 73 && g.notes.join() === 'The MODX kept its own value', 'one Part keeps its own, the others take it: that is said, and no "Checked" after it', g.notes);
  g.notes.length = 0; g.H.turn(W.BY.cutoff, 1, 3); g.quiet(); check(g.notes.join() === 'Checked on the MODX', 'the next change is checked again', g.notes);
  const r = bench(); r.start(); r.E.wantScenes(); const late = r.E.queue().reads; r.notes.length = 0; r.H.grab('r', [W.BY.cutoff], -1); r.H.by('r', [5]); r.H.drop('r'); const r0 = r.t, rq = r.run(3000, () => r.notes.length > 0); check(rq && r.t - r0 < 400 && r.notes.join() === 'Checked on the MODX' && r.E.queue().reads > 20, 'right after a load, with ' + late + ' questions waiting: a change is read back first (' + (r.t - r0) + ' ms)', [r.notes, r.t - r0, r.E.queue().reads]);
  const h = bench(); h.start(); h.quiet(); const sent0 = h.sent.length; for (let i = 0; i < 40; i++) { h.E.message([0xF0, 0x43, 0x00, 0x7F, 0x1C, 0, 5, 7, 0x30, 0x40, 0]); h.run(100); }
  check(h.sent.length - sent0 <= 3, 'while a whole-sound dump comes in, nothing is asked', h.sent.length - sent0); h.run(4000); check(h.sent.length - sent0 > 20, 'afterwards it goes on');
  const i = bench(); i.start(); i.port = null; i.run(100); check(i.E.state === 'off' && !i.E.known, 'the port is gone: nothing is known any more'); i.port = { id: 'x', name: 'MIDIOUT3 (U6MIDI Pro)' }; i.run(100); i.ready(); check(i.E.state === 'ready' && i.E.port.id === 'x', 'it comes back under another number');
  const j = bench(); j.start(); j.quiet(); j.H.turn(W.BY.volume, 0, 7); j.E.stop(); j.run(200); const s1 = j.sent.length; check(j.modx.val(K('volume', 0)) === 97, 'leaving the page: the last change still goes out'); j.run(8000); check(j.sent.length === s1, 'then it is quiet', j.sent.length - s1);
  j.E.overheard([0xF0, 0x43, 0x10, 0x7F, 0x1C, 7, 0x31, 0, 36, 20, 0xF7]); j.E.start(); check(j.E.raw(K('volume', 0)) === 20, 'a change made on another page is known here'); j.modx.put(K('volume', 0), 20); j.ready(); check(j.E.fresh(), 'and the page reads the rest again when it opens');

  // ---- the keys first, and on the other pages only the keys: which Parts they play, where those reach, how far they bend
  const k1 = bench({ parts: [{ name: 'Pad', lo: 0, hi: 54, bend: 12 }, { name: 'Lead', lo: 55, hi: 127 }, { name: 'Arp', keys: 0 }] }), P = W.partKey; let at1 = 0, at2 = 0;
  k1.E.start(); const k0 = k1.t; k1.run(20000, () => { if (!at1 && k1.E.keys()) at1 = k1.t - k0; if (k1.E.state === 'ready' && k1.E.fresh()) at2 = k1.t - k0; return at2 > 0; });
  check(at1 > 0 && at1 < 700 && at2 > 2 * at1, 'what the keys play is known after ' + at1 + ' ms, the whole sound after ' + at2, [at1, at2]);
  let steps = []; const k2 = bench(); k2.E.start(); k2.run(20000, () => { if (steps[steps.length - 1] !== k2.E.progress) steps.push(k2.E.progress); return k2.E.state === 'ready' && k2.E.fresh(); });
  check(steps.length > 20 && steps.every((v, i) => !i || v >= steps[i - 1]) && steps[steps.length - 1] >= 97, 'the bar of a reading only ever grows', steps.slice(-5));
  const u = bench({ parts: [{ name: 'Pad', lo: 0, hi: 54, bend: 12 }, { name: 'Lead', lo: 55, hi: 127 }, { name: 'Arp', keys: 0 }] });
  u.E.peek(); const u0 = u.t; check(u.run(3000, () => u.E.keys()), 'no page shows the MODX: a look at the keys takes ' + (u.t - u0) + ' ms'); u.run(400); const few = u.sent.length;
  check(few < 130 && u.sent.every((m) => (m[2] & 0xF0) === 0x30) && u.E.raw(P(0, 31)) === 54 && u.E.raw(P(1, 30)) === 55 && u.E.raw(P(0, 32)) === 76 && u.E.raw(P(1, 32)) === 66 && u.E.raw(P(2, W.KEYB)) === 0 && u.E.partName(1) === 'Lead' && u.E.name() === 'Made Up One', 'with ' + few + ' questions: where the Parts reach, their bend, their names', few);
  u.run(20000); u.E.peek(); u.run(500); check(u.sent.length === few && !u.E.known && u.E.step() === -1, 'then it is quiet: no second look, nothing every few seconds', u.sent.length - few);
  u.calls.length = 0; u.fromModx(u.modx.scene(3)); u.run(50); check(u.E.scene() === 2 && u.E.keys() && u.E.keysOld() && u.calls.indexOf('old') >= 0, 'another Scene is known at once, and what the keys played goes on until it is read', [u.E.scene(), u.E.keys(), u.E.keysOld(), u.calls]);
  u.run(3000); check(u.sent.length === few, 'it is not read before it is needed'); u.modx.put(P(1, W.KEYB), 0); u.modx.put(P(2, W.KEYB), 1);
  u.E.peek(); u.run(3000, () => !u.E.keysOld()); u.run(300); check(u.E.keys() && u.E.raw(P(1, W.KEYB)) === 0 && u.E.raw(P(2, W.KEYB)) === 1, 'a look after that has the new Scene\'s Parts');
  const u2 = u.sent.length; u.fromModx(u.modx.pick(7)); u.run(50); check(!u.E.keys(), 'another sound: nothing is known about the keys'); u.E.peek(); u.run(500); check(u.sent.length === u2, 'the look waits until the MODX has loaded it'); u.run(3000, () => u.E.keys());
  check(u.E.keys() && u.E.name() === 'Sound 7' && u.E.raw(P(0, 31)) === 127, 'then the new sound\'s keys', [u.E.name(), u.E.raw(P(0, 31))]);
  u.E.start(); u.ready(); check(u.E.known && u.E.fresh() && u.E.raw(K('cutoff', 0)) >= 0 && u.E.partName(1).indexOf('7') > 0, 'the page opens: the whole sound is read');
  u.E.stop(); u.run(200); const u3 = u.sent.length; u.fromModx(u.modx.pick(8)); u.run(50); u.calls.length = 0; u.E.peek(); u.run(3000, () => u.E.keys()); u.run(300); check(u.calls.indexOf('soundChanged') >= 0 && !u.E.known && u.E.raw(K('cutoff', 0)) < 0 && u.sent.length - u3 < 130, 'the page is away and another sound comes: of the old one nothing stays', [u.calls, u.E.known]);
  u.E.peek(); u.E.start(); u.ready(); check(u.E.known && u.E.fresh() && u.E.name() === 'Sound 8', 'and the page reads all of it when it opens');
  u.E.stop(true); u.run(100); check(!u.E.keys() && u.E.known, 'another program takes the MODX over: what was read no longer counts'); u.modx.put(W.NAME, 90); u.E.start(); u.ready(); check(u.E.name() === 'Zound 8' && u.E.fresh(), 'and is read from the start afterwards', u.E.name());
  const n1 = bench({ deaf: true }); n1.E.peek(); n1.run(4000); check(n1.sent.length === 3 && !n1.E.keys() && n1.E.step() === -1, 'a MODX that is off: three questions, then quiet', n1.sent.length); n1.E.peek(); n1.run(1500); check(n1.sent.length === 3, 'and not again right away'); n1.run(6000); check(n1.sent.length === 6, 'after five seconds once more', n1.sent.length);

  // ---- how far a Part's bends go (3.5): told from elsewhere in soundLAB by registered parameter 0, and put back
  const w = bench({ parts: [{ name: 'Pad', bend: 12 }, { name: 'Lead' }] }), far = (p) => [w.E.raw(P(p, 32)) - 64, w.E.raw(P(p, 33)) - 64].join(), tell = (c, l) => l.forEach((m) => { const b = [0xB0 | c].concat(m); w.modx.take(b); w.E.overheard(b); });
  w.start(); w.quiet(); check(far(0) === '12,-12' && far(1) === '2,-2', 'each Part has its own', [far(0), far(1)]);
  tell(1, [[101, 0], [100, 0], [6, 5], [101, 127], [100, 127]]); check(far(1) === '5,-5' && far(0) === '12,-12' && w.modx.val(P(1, 32)) === 69 && w.modx.val(P(1, 33)) === 59, 'Part 2 was told 5: soundLAB knows it without asking', [far(0), far(1)]);
  tell(1, [[6, 9]]); tell(0, [[101, 0], [100, 1], [6, 9]]); check(far(1) === '5,-5' && far(0) === '12,-12', 'the same number for another parameter, or for none, is not this one');
  const wn = w.sent.length; check(w.E.bendBack(1, 3, -1) && w.sent.length === wn + 2 && far(1) === '3,-1' && w.modx.val(P(1, 32)) === 67 && w.modx.val(P(1, 33)) === 63, 'put back: two settings, at once, up and down each on its own', w.sent.slice(wn));
  w.log(); w.quiet(); check(w.E.raw(P(1, 32)) === 67 && w.E.raw(P(1, 33)) === 63 && !w.H.canUndo(), 'and read back; it is nothing for Undo');
  check(!w.E.bendBack(1, 30, -2) && !w.E.bendBack(1, 2, -49) && [16, 88].every((v) => W.allowed(P(0, 32), v) && W.allowed(P(0, 33), v)) && [15, 89].every((v) => !W.allowed(P(0, 32), v)) && !W.allowed(P(0, 34), 64) && !W.allowed(P(0, 64), 1), 'never outside what a MODX takes, and nothing beside those two');
  w.E.stop(true); w.run(200); check(!w.E.bendBack(1, 2, -2), 'another program has the MODX: not by soundLAB');

  // ---- the MODX Wave app
  const L = linkBench(); L.L.open(); L.s.onopen();
  check(L.out[0] === '{"t":"hello","v":1,"app":"soundLAB","yield":true}', 'hello, as LINK.md has it', L.out[0]);
  L.say({ t: 'hello', v: 1, app: 'MODX Wave', controls: [{ id: 'cutoff', name: 'Cutoff', min: -64, max: 63, whole: false }, { id: 'volume', name: 'Volume', min: 0, max: 127, whole: false }, { id: 'superKnob', name: 'Super Knob', min: 0, max: 127, whole: true }] });
  L.say({ t: 'head', state: 'ready', move: true, fresh: true, sound: 'Hello', scene: 1, undo: false, compare: false, parts: [{ p: 1, name: 'A', mute: false }, { p: 2, name: 'B', mute: true }, { p: 4, name: 'C', mute: false }] });
  L.say({ t: 'vals', v: [['cutoff', 1, 0], ['cutoff', 2, 5], ['cutoff', 4, 60], ['superKnob', 0, 40]] });
  check(L.L.up && L.L.get('cutoff', 4) === 60 && L.L.targets(0).join() === '1,4', 'its settings, its sound and its values');
  L.out.length = 0; check(L.L.grab(1, ['cutoff'], 0) && L.L.by_(1, [10.4]), 'a pull over the whole sound'); L.L.by_(1, [10]);
  check(L.out.join() === '{"t":"grab","g":1,"part":0,"ids":["cutoff"]},{"t":"pull","g":1,"by":[10]}', 'grab, then how far since the grab, whole numbers, nothing twice', L.out);
  check(L.L.get('cutoff', 1) === 10 && L.L.get('cutoff', 4) === 63 && L.L.get('cutoff', 2) === 5, 'the picture follows the hand at once, a sleeping Part stays');
  L.say({ t: 'vals', v: [['cutoff', 1, 8]] }); check(L.L.get('cutoff', 1) === 10, 'what the hand holds is not pulled back by a late value');
  L.L.drop(1); L.L.settle(); check(L.out[L.out.length - 1] === '{"t":"drop","g":1}' && L.L.get('cutoff', 1) === 8, 'let go: the app\'s own value counts');
  L.L.grab(2, ['volume'], 1); L.say({ t: 'drop', g: 2, why: 'Another Scene' }); check(L.dropped.join() === '2 Another Scene' && !L.L.holding(), 'the app can take the hand off');
  L.say({ t: 'ask', no: 30, part: 0, why: 'Your changes would be lost' }); check(L.L.ask && L.L.ask.no === 30, 'its question before a load'); L.say({ t: 'head', state: 'ready', move: true, fresh: true, sound: 'Thirty', scene: 1, parts: [] }); check(!L.L.ask, 'is gone with the new sound');
  L.say('nonsense'); L.s.onmessage({ data: '{' }); L.say({ t: 'something new' }); check(L.L.up, 'words it does not know are left alone');
  L.L.grab(3, ['superKnob'], 0); L.s.onclose(); check(!L.L.up && !L.L.head && /gone/.test(L.dropped.pop()), 'the app is closed: the hand lets go');
  L.L.open(); L.s.onopen(); L.say({ t: 'hello', v: 2, controls: [] }); check(!L.L.up && L.closed === 1, 'another version is not talked to');

  console.log(bad ? 'FAILED: ' + bad : 'ALL PASS'); process.exit(bad ? 1 : 0);
})();

function linkBench() {
  const b = { out: [], dropped: [], closed: 0 };
  b.L = W.link({
    now: () => 5000, changed: () => { }, yield: () => true, dropped: (g, why) => b.dropped.push(g.join() + ' ' + why),
    socket: (url) => { b.url = url; b.s = { readyState: 1, send: (x) => b.out.push(x), close: () => { b.closed++; } }; return b.s; }
  });
  b.say = (o) => b.s.onmessage({ data: typeof o === 'string' ? o : JSON.stringify(o) });
  return b;
}
