/* THE MODX'S SOUND, LIVE: the pure parts (3.1; window.SLModxWire; docs/MODX-WAVE.md; suites modxwire, modxlink)
 *
 * One model of the sound the MODX has right now, for the MODX Wave page (js/modxwave.js) and for whoever asks
 * which Parts the keys play (js/midihub.js). TWO WAYS TO THE INSTRUMENT, ONE FACE:
 *   'link'  the MODX Wave app on the same PC (ws://127.0.0.1:4597, its LINK.md version 1). It alone reads and
 *           changes the MODX and keeps the Undo list; soundLAB sends what the hand does and draws what it says.
 *   'midi'  soundLAB itself, over the port js/rig.js knows as a MODX (an iPad, or no such app on this PC).
 *
 * This file, top to bottom: the settings it can change (names and addresses), the only bytes that may go out,
 * engine() = reading and writing one setting at a time, hands() = pulls, Undo and Compare, link() = the app's
 * side. All of it is pure (no DOM, no App): suite modxwire runs it in Node against tests/fake-modx.js. It is a
 * port of the MODX Wave app's own rules, which were tried on the real instrument: keep them the same.
 * js/modx.js = App.modx picks the way and gives both the same face.
 *
 * WHAT IT NEVER DOES: STORE, a System setting, a note, an address that is not in the list below, a change while
 * a sound is being read or while Compare shows "before".
 */
(function (root, make) {
  'use strict';
  var api = make();
  if (typeof module === 'object' && module.exports) { module.exports = api; return; }
  root.SLModxWire = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---- the settings: Yamaha MODX Data List p.197-202 (whole sound), p.207-212 (Part, Scene memory), p.217 (waves).
  // A key is the three address bytes in one number. Parts count from 0 in here, from 1 on the face.
  var SCENE = 0x304C00, NAME = 0x304000, SUPER = 0x304B00, SWITCH = 22, KEYB = 23, MUTE = 24, BENDUP = 32, BENDDN = 33, MAXP = 16;
  var OWN = 100000;                          // sound numbers from here on = the User banks (bank * 128 + program)

  function one(id, name, off, min, max, bias, am) {
    return { id: id, name: name, off: off, min: min, max: max, bias: bias || 0, am: am || 0, whole: false, toggle: max === 1 && min === 0 };
  }
  function all(id, name, key, min, max, bias) {
    return { id: id, name: name, key: key, min: min, max: max, bias: bias || 0, whole: true, toggle: max === 1 && min === 0 };
  }
  var ONES = [
    one('volume', 'Volume', 36, 0, 127), one('pan', 'Pan', 37, -63, 63, 64), one('cutoff', 'Cutoff', 80, -64, 63, 64),
    one('resonance', 'Resonance', 81, -64, 63, 64), one('attack', 'Attack', 70, -64, 63, 64), one('decay', 'Decay', 71, -64, 63, 64),
    one('sustain', 'Sustain', 72, -64, 63, 64), one('release', 'Release', 73, -64, 63, 64), one('reverb', 'Reverb', 41, 0, 127),
    one('variation', 'Variation', 42, 0, 127), one('pitch', 'Pitch', 45, -24, 24, 64), one('dryLevel', 'Dry level', 44, 0, 127),
    one('filterAttack', 'Filter attack', 74, -64, 63, 64), one('filterDecay', 'Filter decay', 75, -64, 63, 64),
    one('filterSustain', 'Filter sustain', 76, -64, 63, 64), one('filterRelease', 'Filter release', 77, -64, 63, 64),
    one('filterDepth', 'Filter depth', 78, -64, 63, 64), one('glide', 'Glide', 49, 0, 1), one('glideTime', 'Glide time', 50, 0, 127),
    one('monoPoly', 'Mono / Poly', 54, 0, 1), one('motionSeq', 'Motion seq', 116, 0, 1), one('arpeggio', 'Arpeggio', 0, 0, 1, 0, 0x60),
    one('keyboard', 'Keyboard', KEYB, 0, 1), one('fromNote', 'From note', 30, 0, 127), one('toNote', 'To note', 31, 0, 127),
    one('low', 'Low', 85, -32, 32, 64), one('mid', 'Mid', 89, -32, 32, 64), one('high', 'High', 93, -32, 32, 64)];
  var WHOLES = [
    all('superKnob', 'Super Knob', SUPER, 0, 127), all('mainVolume', 'Main volume', 0x304038, 0, 127),
    all('reverbLevel', 'Reverb level', 0x304144, 0, 127), all('variationLvl', 'Variation lvl', 0x304244, 0, 127),
    all('arpeggioAll', 'Arpeggio all', 0x304703, 0, 1), all('motionAll', 'Motion all', 0x304800, 0, 1)];
  ['Low', 'Low mid', 'Mid', 'High mid', 'High'].forEach(function (n, i) {
    WHOLES.push(all('main' + n.replace(/ (.)/, function (m, c) { return c.toUpperCase(); }), 'Main ' + n, 0x304500 + i * 4, -12, 12, 64));
  });
  var i0;
  for (i0 = 0; i0 < 8; i0++) {
    ONES.push(one('partKnob' + (i0 + 1), 'Part knob ' + (i0 + 1), 106 + i0, 0, 127));
    WHOLES.push(all('knob' + (i0 + 1), 'Knob ' + (i0 + 1), 0x304053 + i0, 0, 127));
  }
  var LIST = ONES.concat(WHOLES), BY = {};
  LIST.forEach(function (c) { BY[c.id] = c; });

  function partKey(p, off, am) { return 0x310000 | (((am || 0) | p) << 8) | off; }
  function keyOf(c, p) { return c.whole ? c.key : partKey(p, c.off, c.am); }
  // the raw wave inside each of the eight Elements of a sampled Part: on or off, bank, number (two bytes), when it plays
  function elemKey(el, p, off) { return 0x410000 | el << 12 | p << 8 | off; }
  function isWave(key) { return (key >> 16) === 0x41; }
  function wide(key) { return isWave(key) && (key & 0xFF) === 3; }
  // what each of the eight Scenes remembers: k 6 / 7 / 8 = it remembers the Parts, the mix, the swell; 10 = the Super Knob
  function sceneKey(s, k) { return SCENE | (1 + s * 16 + k); }
  function scenePartKey(s, p, off) { return 0x360000 | s << 12 | p << 8 | off; }
  function sceneMem(key) { return (key >> 16) === 0x36 || ((key & 0xFFFF80) === SCENE && key !== SCENE); }
  function noScene(key) { return sceneMem(key) || isWave(key); }        // the same in every Scene
  // the Part setting behind each place of a Scene's memory of one Part
  var FROM_PART = [24, 36, 37, 41, 42, 44, 80, 81, 78, 70, 71, 72, 73];

  // THE ONLY THINGS THAT MAY EVER GO OUT AS A CHANGE
  function allowed(key, v) {
    if (v !== Math.floor(v)) return false;
    if (isWave(key)) { var wo = key & 0xFF; return (key & 0x8000) === 0 && (wo === 3 ? v >= 1 && v <= 6347 : wo === 1 && v >= 0 && v <= 9); }
    if (!(v >= 0 && v <= 127)) return false;
    var i, c;
    for (i = 0; i < WHOLES.length; i++) { c = WHOLES[i]; if (c.key === key) return v >= c.min + c.bias && v <= c.max + c.bias; }
    if (key === SCENE) return v < 8;
    if ((key & 0xFFFF80) === SCENE) { var k = ((key & 0x7F) - 1) & 15; return k === 10 || (k >= 6 && k <= 8 && v < 2); }
    if ((key >> 16) === 0x36) { var so = key & 0xFF; return ((key >> 12) & 15) < 8 && so <= 12 && (so !== 0 || v < 2) && (so !== 2 || v > 0); }
    if ((key >> 16) !== 0x31) return false;
    var off = key & 0xFF, am = (key >> 8) & 0x70;
    if ((off === MUTE || off === SWITCH) && am === 0) return v < 2;
    if ((off === BENDUP || off === BENDDN) && am === 0) return v >= 16 && v <= 88;      // (only put back: js/midihub.js HOW FAR)
    for (i = 0; i < ONES.length; i++) { c = ONES[i]; if (c.off === off && c.am === am) return v >= c.min + c.bias && v <= c.max + c.bias; }
    return false;
  }
  function changeBytes(key, v) {
    if (key === SUPER) return [0xB0, 95, v];
    if (key === SCENE) return [0xB0, 92, v * 16];
    var h = [0xF0, 0x43, 0x10, 0x7F, 0x1C, 0x07, key >> 16, (key >> 8) & 0x7F, key & 0x7F];
    return wide(key) ? h.concat([v >> 7, v & 0x7F, 0xF7]) : h.concat([v, 0xF7]);
  }
  function askBytes(key) { return [0xF0, 0x43, 0x30, 0x7F, 0x1C, 0x07, key >> 16, (key >> 8) & 0x7F, key & 0x7F, 0xF7]; }
  // a whole sound (or one Part of it) from a bank: factory banks 0-17, User banks 32-36
  function loadBytes(no, part) {
    var at = no >= OWN ? no - OWN : no - 1, ch = part < 0 ? 0 : part;
    return [[0xB0 | ch, 0, part < 0 ? 0x40 : 0x3F], [0xB0 | ch, 32, at >> 7], [0xC0 | ch, at & 127]];
  }
  function canLoad(no, part) {
    return no === Math.floor(no) && ((no >= 1 && no <= 2227) || (part < 0 && no >= OWN + 32 * 128 && no < OWN + 37 * 128));
  }

  // ---- the engine: one setting at a time, the newest value only, every change read back. io:
  //   now() ms, route() -> {id, name} | null, send(bytes) -> bool, changed(what), wake(), nameOf(no), learn(no, name)
  // step() does the next small thing and says in how many ms it wants to be called again (-1 = nothing to do).
  function engine(io) {
    var val = new Map(), want = new Map(), asked = new Map(), wrote = new Map(), check = new Map(), tries = new Map();
    var checking = new Set(), named = new Set(), into = new Map(), writes = [], reads = [];
    var total = 1, misses = 0, answers = 0, full = true, wholeRead = false, moved = false, newSound = false;
    var stage = 0, seen = new Set(), keysNow = false, keysOld = false, peeking = false;       // (see "a reading goes in four steps")
    var rereadAt = Infinity, pollAt = 0, lookAt = 0, bulkAt = -1e9, lastSound = null, pollPart = 0, hello = null, door = null;
    var req = null, load = null;               // req: asked for by a tap, load: on its way
    var E = { state: 'off', known: false, settling: false, active: false, port: null, progress: 0, note: null, sent: 0, questions: 0 };

    function bump(what) { if (io.changed) io.changed(what); }
    function say(text, bad) { E.note = { text: text, bad: !!bad, at: io.now() }; bump('note'); }
    function raw(key) { var v = val.get(key); return v === undefined ? -1 : v; }
    function text(key, len) {
      var s = '';
      for (var i = 0; i < len; i++) { var v = val.get(key + i); s += v >= 32 && v < 127 ? String.fromCharCode(v) : ' '; }
      return s.trim();
    }
    function name() { return text(NAME, 20); }
    function partName(p) { return text(partKey(p, 0), 20); }
    function exists(p) { return raw(partKey(p, SWITCH)) > 0 && partName(p) !== ''; }   // an empty Part answers too: it has no name
    function fresh() { return E.known && !E.settling; }
    function wake() { if (io.wake) io.wake(); }
    function put(key) { reads.push(key); }
    // the read-backs of a pull: "Checked" is said once, when all of them came through, and never after a "kept its own value"
    var kept = false;
    function idle() { return !writes.length && !check.size && !checking.size; }
    function settled(bad) { if (bad) { kept = true; say(bad, true); } else if (!kept && idle()) say('Checked on the MODX'); }

    // another sound (whole) or another Scene: what was read is old
    function again(whole, ms) {
      if (whole) keysNow = false; else keysOld = true;
      reread(whole, ms); bump('old');
    }
    function reread(whole, ms) {
      if (whole || (E.state === 'reading' && wholeRead)) full = true;
      var at = io.now() + (ms || 0);
      if (rereadAt === Infinity || at > rereadAt) rereadAt = at;
      E.settling = true; bump('head'); wake();
    }
    function set(key, v) {
      if (!E.known || !allowed(key, v)) return false;
      if (key === SCENE) again(false, 400);
      if (idle()) kept = false;
      val.set(key, v); want.set(key, v);
      if (writes.indexOf(key) < 0) writes.push(key);
      check.delete(key); checking.delete(key);
      bump(key === SCENE ? 'head' : 'vals'); wake();
      return true;
    }
    // a Part's own bend range put back (js/midihub.js HOW FAR): at once, it also has to go out while the page closes
    function bendBack(p, up, down) {
      var l = [[partKey(p, BENDUP), up + 64], [partKey(p, BENDDN), down + 64]];
      if (!E.port || !keysNow || !l.every(function (x) { return allowed(x[0], x[1]); })) return false;
      return l.every(function (x) { val.set(x[0], x[1]); want.set(x[0], x[1]); wrote.set(x[0], io.now()); check.set(x[0], io.now() + 260); E.sent++; wake(); return io.send(changeBytes(x[0], x[1])); });
    }
    function forget(test) { val.forEach(function (v, k) { if (test(k) && writes.indexOf(k) < 0) val.delete(k); }); }
    function clearAsks() { reads.length = 0; asked.clear(); tries.clear(); checking.clear(); }
    function state(s) { if (E.state !== s) { E.state = s; bump('head'); } }

    // the port is gone, or the MODX: nothing old goes out after a break
    function drop(s, wait) {
      clearAsks(); check.clear(); writes.length = 0; misses = 0; hello = null; full = true; rereadAt = Infinity; E.settling = false;
      if (load) lastSound = '';
      req = load = null; E.known = false; E.port = null; lookAt = io.now() + (wait || 0); keysNow = keysOld = false;
      state(s);
    }
    function start() { if (E.active) return; E.active = true; peeking = false; if (E.port) reread(!E.known, 0); else lookAt = 0; wake(); }
    // the changes still waiting go out first (step). gone = the sound may become another one from now on without a word
    function stop(gone) { E.active = peeking = false; if (gone) { keysNow = keysOld = false; full = true; } wake(); }
    // while the page is away: only what the keys need, once, then quiet again. It is there as soon as E.keys() says so
    function peek() {
      if (E.active || peeking || (keysNow && !keysOld)) return;
      peeking = true; if (E.port && rereadAt === Infinity) reread(false, 0); wake();
    }

    // A READING GOES IN FOUR STEPS, AND THE KEYS COME FIRST: 0 = which of the Parts 1-8 the MODX's own keys play, 1 = their
    // names, where they reach and how far they bend, and the sound's name: now the LUMI can play it (keysNow), 2 = the whole
    // sound and every Part's name, 3 = every setting of every Part that is there. While the page is away only 0 and 1 are
    // read (about half a second). whole = false: only another Scene, the names stay the same.
    var STEPS = [0, 3, 20, 75, 100];           // how far each step gets, in percent
    function need(key) { if (!seen.has(key)) { seen.add(key); put(key); } }
    function begin(whole) {
      var cut = reads.length > 0, p;
      wholeRead = whole; if (E.active) full = false;
      clearAsks(); seen.clear(); stage = 0;
      need(SCENE); for (p = 0; p < 8; p++) { need(partKey(p, SWITCH)); need(partKey(p, KEYB)); }
      total = reads.length;
      if (whole || cut) { named.clear(); forget(isWave); }
      E.progress = 0; E.state = 'reading'; bump('head');
    }
    function nextStep() {
      var p, i; stage++;
      if (stage === 1) {
        for (p = 0; p < 8; p++) if (raw(partKey(p, SWITCH)) > 0 && raw(partKey(p, KEYB)) > 0) {
          if (wholeRead) for (i = 0; i < 20; i++) need(partKey(p, i));
          [30, 31, MUTE, 32, 33, 64].forEach(function (o) { need(partKey(p, o)); });
        }
        if (wholeRead) for (i = 0; i < 20; i++) need(NAME + i);
      } else if (stage === 2) {
        keysNow = true; keysOld = false; bump('vals');
        if (!E.active) return keysOnly();
        WHOLES.forEach(function (c) { need(c.key); });
        if (wholeRead) for (i = 0; i < 128; i++) need(0x305000 + i);                  // the eight knobs' names
        for (p = 0; p < MAXP; p++) { need(partKey(p, SWITCH)); need(partKey(p, MUTE)); if (wholeRead) for (i = 0; i < 20; i++) need(partKey(p, i)); }
      } else if (stage === 3) {
        for (p = 0; p < MAXP; p++) if (exists(p)) { ONES.forEach(function (c) { need(keyOf(c, p)); }); [32, 33, 64].forEach(function (o) { need(partKey(p, o)); }); }
      } else readOver();
      total = Math.max(1, reads.length);
      return 0;
    }
    // the page is away: enough. Was it another sound than the page knows, then nothing of that one stays
    function keysOnly() {
      peeking = false;
      if (E.known && (newSound || lastSound !== name())) {
        E.known = newSound = false; lastSound = name(); into.clear();
        if (io.soundChanged) io.soundChanged();
      }
      if (!E.known) { full = true; forget(function (k) { return !seen.has(k); }); }
      state(E.known ? 'ready' : 'looking'); bump('head');
      return -1;
    }

    // a sound picked in the list: the bank and program bytes on channel 1, or on one Part's own channel. It replaces the
    // sound in the MODX's edit memory, like picking it on the MODX; nothing stored is touched. The name read back proves it.
    // The next one may be picked before the last one is read: the MODX plays it at once, the reading starts over.
    function loadSound(no, nm, part) {
      if ((!E.known && !(part < 0 && browsing())) || !canLoad(no, part)) return false;
      if (part < 0) { writes.length = 0; check.clear(); checking.clear(); }
      req = { no: no, name: nm || '', part: part }; wake();
      return true;
    }
    function browsing() { return !!(load && load.part < 0) || !!(req && req.part < 0); }
    function sendLoad() {
      var r = req, ok = true; req = null;
      load = { no: r.no, name: r.name, part: r.part, old: fresh() ? (r.part < 0 ? name() : partName(r.part)) : null };
      moved = false; clearAsks(); forget(sceneMem); E.state = 'reading'; E.known = false;
      loadBytes(r.no, r.part).forEach(function (b) { ok = io.send(b) && ok; });
      E.sent++; E.progress = 0;
      if (!ok) { drop('silent', 3000); return; }
      again(true, 900);
    }
    function bare(s) { return String(s || '').replace(/[^A-Za-z0-9]/g, '').toLowerCase(); }
    function loaded() {
      var l = load; if (!l) return;
      load = null; newSound = false;
      if (l.part >= 0) {
        var p = l.part, pn = partName(p), same = pn === l.old && !moved, twin = (l.name && l.name.trim() === l.old) || into.get(p) === l.no;
        var took = name() === lastSound && pn !== '' && (!same || twin), off = raw(partKey(p, SWITCH)) === 0;
        if (took) {
          into.set(p, l.no);
          if (off) { set(partKey(p, SWITCH), 1); again(false, 400); }
          if (p < 8 && (off || raw(partKey(p, KEYB)) === 0)) set(partKey(p, KEYB), 1);
          if (io.partLoaded) io.partLoaded(p);
        }
        say(took ? 'Part ' + (p + 1) + ' is now ' + pn : 'Part ' + (p + 1) + ' did not change. Set MIDI I/O Mode to Multi on the MODX', !took);
        return;
      }
      into.clear();
      if (name() === l.old && !moved) {
        var mine = l.no >= OWN ? io.nameOf && io.nameOf(l.no) === l.old : bare(l.name) === bare(l.old);
        say(mine ? name() + ' is loaded' : 'Nothing changed: the MODX did not load it, or it is the same sound', !mine);
        return;
      }
      if (io.soundChanged) io.soundChanged();
      lastSound = name();
      if (l.no >= OWN) { if (io.learn) io.learn(l.no, name()); l.name = name(); }
      var ok = bare(l.name) === bare(name());
      say(ok ? 'Loaded ' + name() : 'The MODX loaded ' + name() + ' instead', !ok);
    }

    // things asked for once per sound, after everything else
    function wantKnobNames(p) {
      if (p < 0 || E.state !== 'ready' || named.has(p)) return;
      named.add(p); for (var i = 0; i < 128; i++) put(0x370000 | p << 8 | i); wake();
    }
    function wantScenes() {
      if (E.state !== 'ready' || named.has(1000)) return;
      named.add(1000);
      for (var s = 0; s < 8; s++) {
        [6, 7, 8, 10].forEach(function (k) { put(sceneKey(s, k)); });
        for (var p = 0; p < MAXP; p++) if (exists(p)) for (var o = 0; o < 13; o++) put(scenePartKey(s, p, o));
      }
      wake();
    }
    function scenesMissing() { if (!reads.length && !asked.size) named.delete(1000); }
    function wantWaves(p) {
      if (E.state !== 'ready') return;
      if (!named.has(2000 + p)) { named.add(2000 + p); put(elemKey(0, p, 3)); put(elemKey(0, p, 0)); wake(); return; }
      if (raw(elemKey(0, p, 3)) < 0 || raw(elemKey(0, p, 0)) < 0 || named.has(2100 + p)) return;
      named.add(2100 + p);
      for (var e = 0; e < 8; e++) [0, 1, 3, 12].forEach(function (o) { if (e > 0 || o === 1 || o === 12) put(elemKey(e, p, o)); });
      wake();
    }
    // 1 = its waves are known, 0 = still asking, -1 = it does not answer: FM or drums, no wave to swap
    function wavesOf(p) {
      var known = true, e;
      for (e = 0; e < 8 && known; e++) known = [0, 1, 3, 12].every(function (o) { return raw(elemKey(e, p, o)) >= 0; });
      if (known) return 1;
      var k = elemKey(0, p, 3), k0 = elemKey(0, p, 0);
      return !named.has(2000 + p) || reads.indexOf(k) >= 0 || asked.has(k) || reads.indexOf(k0) >= 0 || asked.has(k0) || raw(k) >= 0 ? 0 : -1;
    }

    // how much of the reading is done, 0-100 -> the questions still open
    function howFar() {
      var left = reads.length + asked.size, was = E.progress; if (!E.active || E.state !== 'reading' || rereadAt !== Infinity) return left;
      E.progress = Math.round(STEPS[stage] + (STEPS[stage + 1] - STEPS[stage]) * Math.max(0, 1 - left / total));
      if (E.progress !== was) bump('progress');
      return left;
    }

    function readOver() {
      E.state = 'ready'; E.known = true;
      loaded();
      if (newSound || (lastSound !== null && lastSound !== name())) {
        forget(noScene); named.clear(); into.clear();
        if (io.soundChanged) io.soundChanged();
      }
      newSound = false; lastSound = name();
      if (rereadAt === Infinity && writes.indexOf(SCENE) < 0) E.settling = false;
      pollAt = io.now() + 2000;
      bump('head');
    }

    function step() {
      var t = io.now(), key, i, r;
      if (!E.active && !peeking && !(E.port && writes.length)) return -1;
      r = io.route();
      if (!E.port) {
        if (!r) { state('off'); return E.active ? 500 : rest(); }
        if (r.id !== door) { door = r.id; hello = null; lookAt = 0; if (E.state === 'silent') state('looking'); }     // another port than the one that kept silent: ask there at once
        if (t < lookAt) return Math.min(500, lookAt - t);
        // is it there? three questions for its name
        if (!hello) { hello = { n: 0, at: -1e9 }; answers = 0; if (E.state !== 'silent') state('looking'); }   // (asked again every five seconds: still silent)
        if (answers > 0) { E.port = r; hello = null; misses = 0; begin(true); return 0; }
        if (t - hello.at < 300) return 300 - (t - hello.at);
        if (hello.n >= 3) { hello = null; lookAt = t + 5000; state('silent'); return E.active ? 500 : rest(); }
        hello.n++; hello.at = t; if (!io.send(askBytes(NAME))) { hello = null; lookAt = t + 3000; state('silent'); }
        return 300;
      }
      if (!r || r.id !== E.port.id) { drop(r ? 'looking' : 'off', 0); return 0; }
      // 1. changes
      if (writes.length) {
        key = writes.shift();
        if (!io.send(changeBytes(key, want.get(key)))) { drop('silent', 3000); return 500; }
        if (key === SCENE) again(false, 400);
        E.sent++; wrote.set(key, t); check.set(key, t + 260);
        return 4;
      }
      if (!E.active && !peeking) return -1;
      if (req) { sendLoad(); return 4; }
      // a whole-sound dump another program asked for is coming in: ask nothing until 1.5 s after it
      if (t - bulkAt < 1500) { asked.forEach(function (v, k) { asked.set(k, t); }); return 50; }
      // 2. read-backs that are due: before everything else that waits (right after a load that is a few hundred questions)
      check.forEach(function (at, k) { if (t >= at) { check.delete(k); checking.add(k); reads.unshift(k); } });
      // 3. questions without an answer: twice more, then let it go
      asked.forEach(function (at, k) {
        if (t - at <= 300) return;
        asked.delete(k); misses++;
        var n = tries.get(k) || 0;
        if (n < (E.state === 'reading' ? 12 : 2)) { tries.set(k, n + 1); put(k); }
        else { tries.delete(k); if (checking.delete(k)) settled('The MODX did not confirm the change'); else if (isWave(k)) bump('vals'); }
      });
      if (misses >= 36) { drop('silent', 3000); return 500; }        // about 4 s without a single answer
      if (t >= rereadAt) { rereadAt = Infinity; begin(full); }
      // 4. the next question, at most three on their way
      while (reads.length && asked.size < 3) {
        key = reads.shift(); if (asked.has(key)) continue;
        asked.set(key, t);
        if (!io.send(askBytes(key))) { drop('silent', 3000); return 500; }
        E.questions++; howFar();
        return 2;
      }
      if (E.state === 'reading' && rereadAt === Infinity) return howFar() ? 100 : nextStep();
      if (!E.active) return Math.max(20, Math.min(400, rereadAt - t));
      // 5. every few seconds: is it still the same sound and Scene?
      if (E.state === 'ready' && t >= pollAt && !reads.length && !asked.size) {
        pollAt = t + 2500;
        for (i = 0; i < 20; i++) put(NAME + i);
        put(SCENE); put(SUPER);
        for (i = 1; i <= MAXP; i++) { var q = (pollPart + i) % MAXP; if (exists(q)) { pollPart = q; for (var c = 0; c < 20; c++) put(partKey(q, c)); break; } }
        return 0;
      }
      return asked.size || check.size ? 60 : Math.max(20, Math.min(400, pollAt - t, rereadAt - t));
    }

    function rest() { peeking = false; return -1; }

    // a setting of the whole sound that nothing else moves (the Super Knob turns the other knobs)
    function steady(key) { return key !== SUPER && !(key >= 0x304053 && key <= 0x30405A) && WHOLES.some(function (c) { return c.key === key; }); }
    // a value from the MODX: an answer, or a knob turned on the MODX itself
    function got(key, v) {
      answers++; misses = 0;
      var inPart = (key >> 16) === 0x31 && (key & 0x7000) === 0, partNm = inPart && (key & 0xFF) < 20, nm = key >= NAME && key < NAME + 20;
      var p = (key >> 8) & 15, real = (key >> 16) === 0x31 && ((key & 0xFF) < 106 || (key & 0xFF) > 113);
      var asks = asked.delete(key), old = val.get(key), swapped = false, other = false, touched = false;
      tries.delete(key);
      if (writes.indexOf(key) >= 0 || check.has(key)) return;           // a newer change is on its way
      if (checking.delete(key)) settled(want.get(key) !== v ? 'The MODX kept its own value' : '');
      else if (io.now() - (wrote.has(key) ? wrote.get(key) : -1e9) < 200) return;
      if (old === v) { wake(); return; }
      if ((real || (!(load && load.part >= 0) && steady(key))) && !(load && load.part >= 0 && p !== load.part)) moved = true;
      swapped = partNm && E.state === 'reading' && (!load || (load.part >= 0 && p !== load.part)) && old !== undefined;
      other = E.state === 'ready' && old !== undefined && (nm || partNm || key === SCENE);
      touched = (real || steady(key)) && !other && !asks && fresh();
      val.set(key, v);
      if (other) {
        if (nm) { writes.length = 0; check.clear(); checking.clear(); forget(sceneMem); }
        again(key !== SCENE, 500);
        if (nm) { if (io.soundChanged) io.soundChanged(); } else if (partNm && io.partSwapped) io.partSwapped(p);
      }
      if (swapped && io.partSwapped) io.partSwapped(p);
      if (touched && io.touched) io.touched();
      bump('vals'); wake();
    }
    // every message from the MODX's own port
    function message(b) {
      if (!b || !b.length) return;
      var st = b[0] & 0xF0;
      if (b[0] < 0xF0) {
        if (st === 0xC0 || (st === 0xB0 && b[1] === 92)) { if (b[0] === 0xC0) newSound = true; else if (b[0] === 0xB0) sceneSaid(b[2]); if (E.port) again(st === 0xC0, 700); }
        else if (b[0] === 0xB0 && b[1] === 95 && E.known) got(SUPER, b[2]);
        return;
      }
      if (b[0] !== 0xF0 || b[1] !== 0x43 || b[4] !== 0x1C) return;
      if ((b[2] & 0xF0) === 0) { bulkAt = io.now(); return; }
      if ((b[2] & 0xF0) !== 0x10 || b[5] !== 0x07) return;
      var key = b[6] << 16 | b[7] << 8 | b[8];
      if (b.length === 11) got(key, b[9]);
      else if (b.length === 12 && wide(key)) got(key, b[9] << 7 | b[10]);
    }
    // a Scene number that passed by is the Scene now; the reading after it proves it
    function sceneSaid(v) { if (E.port && writes.indexOf(SCENE) < 0) val.set(SCENE, Math.min(7, v >> 4)); }
    // something soundLAB itself sent to that port from another place (a Live set, the MIDI page)
    var told = {};
    function overheard(b) {
      if (!E.port) return;
      var st = b[0] & 0xF0;
      if (b[0] < 0xF0) {
        if (st === 0xC0) { newSound = true; again(true, 900); }
        else if (st === 0xB0 && b[1] === 92) { if (b[0] === 0xB0) sceneSaid(b[2]); again(false, 500); }
        else if (b[0] === 0xB0 && b[1] === 95) { val.set(SUPER, b[2]); bump('vals'); }
        else if (st === 0xB0 && (b[1] === 101 || b[1] === 100 || b[1] === 6)) {          // registered parameter 0 = how far its bends go
          var ch = b[0] & 15, r = told[ch] || (told[ch] = [127, 127]);
          if (b[1] !== 6) r[b[1] === 101 ? 0 : 1] = b[2]; else if (!r[0] && !r[1]) { val.set(partKey(ch, BENDUP), 64 + b[2]); val.set(partKey(ch, BENDDN), 64 - b[2]); bump('vals'); }
        }
        return;
      }
      if (b.length === 11 && b[1] === 0x43 && (b[2] & 0xF0) === 0x10 && b[4] === 0x1C && b[5] === 0x07) {
        val.set(b[6] << 16 | b[7] << 8 | b[8], b[9]); if (io.touched) io.touched(); bump('vals');
      }
    }

    E.raw = raw; E.text = text; E.name = name; E.partName = partName; E.exists = exists; E.fresh = fresh;
    E.scene = function () { return raw(SCENE); };
    // which Parts the MODX's keys play is known; keysOld: the Scene changed since, worth another look
    E.keys = function () { return !!E.port && keysNow; }; E.keysOld = function () { return keysOld; };
    E.bendBack = bendBack; E.peek = peek; E.awake = function () { return !!E.port || E.active || peeking; };
    E.muted = function (p) { return raw(partKey(p, MUTE)) === 1; };
    E.set = set; E.again = again; E.load = loadSound; E.start = start; E.stop = stop; E.step = step; E.message = message; E.overheard = overheard;
    E.wantScenes = wantScenes; E.scenesMissing = scenesMissing; E.wantKnobNames = wantKnobNames; E.wantWaves = wantWaves; E.wavesOf = wavesOf;
    E.loading = function () { return !!(load || req); }; E.browsing = browsing;
    E.busyWriting = function () { return writes.length > 0; };
    E.queue = function () { return { writes: writes.length, reads: reads.length, asked: asked.size, check: check.size }; };
    E.drop = drop;
    return E;
  }

  // ---- the hands: pulls, Undo, Compare, what a Scene keeps. One pull = one Undo step; quick turns on one setting are
  // one step. Undo knows the Scenes: a step goes back in the Scene it was made in. A value goes in only through E.set.
  var S32 = 4294967296;
  function hands(E, io) {
    var before = new Map(), after = new Map(), steps = [], step = null, stepOf = '', stepAt = 0, compareScene = 0, pulls = {};
    var H = { partsChanged: false, hint: null };

    function say(s) { H.hint = { text: s, at: io.now() }; if (io.changed) io.changed('hint'); }
    function slot(key) { return (noScene(key) ? 0 : E.scene() + 1) * S32 + key; }
    function here(s) { var n = Math.floor(s / S32); return n === 0 || n === E.scene() + 1; }
    function keyIn(s) { return s % S32; }
    function ofPart(s, p) { var k = keyIn(s), b = k >> 16; return (b === 0x31 || b === 0x36 || b === 0x41) && ((k >> 8) & 15) === p; }
    function parts() { var l = []; for (var p = 0; p < MAXP; p++) if (E.exists(p)) l.push(p); return l; }
    // part -1 = every Part that is not muted
    function keys(c, part) {
      if (c.whole) return [c.key];
      return (part >= 0 ? [part] : parts().filter(function (p) { return !E.muted(p); })).map(function (p) { return keyOf(c, p); });
    }
    function why() {
      if (!E.known) return 'The sound is not read yet';
      if (!E.fresh()) return 'One moment, still reading';
      if (after.size) return 'This is the sound before. Press Compare again first';
      return '';
    }
    function busy() { var w = why(); if (w) say(w); return !!w; }

    function change(key, v) {
      if (!E.fresh() || !allowed(key, v)) return false;
      var old = E.raw(key), s = slot(key);
      if (old < 0 || old === v) return false;
      if (!before.has(s)) before.set(s, old);
      if (!step) { step = new Map(); steps.push(step); }
      if (!step.has(s)) step.set(s, old);
      stepAt = io.now();
      return E.set(key, v);
    }
    function newStep() { step = null; stepOf = ''; }
    function stepOn(what) { if (what !== stepOf || io.now() - stepAt > 800) step = null; stepOf = what; }
    function clamp(c, v) { return Math.max(c.min + c.bias, Math.min(c.max + c.bias, v)); }

    function grab(g, list, part) {
      if (busy()) return false;
      newStep();
      pulls[g] = list.map(function (c) { return { c: c, from: keys(c, part).map(function (k) { return [k, E.raw(k)]; }) }; });
      return true;
    }
    function by(g, list) {
      var p = pulls[g]; if (!p || !E.fresh() || after.size) return false;
      p.forEach(function (q, i) {
        if (typeof list[i] !== 'number') return;
        q.from.forEach(function (f) { if (f[1] >= 0) change(f[0], clamp(q.c, f[1] + Math.round(list[i]))); });
      });
      return true;
    }
    function drop(g) { if (!pulls[g]) return; delete pulls[g]; newStep(); }
    function dropAll(text) { var had = Object.keys(pulls); pulls = {}; newStep(); if (had.length && io.dropped) io.dropped(had, text); }
    // a turn of a wheel, + or -, an arrow key
    function turn(c, part, n) {
      if (busy()) return false;
      stepOn(c.id + part);
      keys(c, part).forEach(function (k) { var v = E.raw(k); if (v >= 0) change(k, clamp(c, v + n)); });
      return true;
    }
    function put(c, part, v) {
      if (busy()) return false;
      stepOn(c.id + part);
      keys(c, part).forEach(function (k) { change(k, clamp(c, v + c.bias)); });
      return true;
    }

    function canUndo() { var yes = false; before.forEach(function (v, s) { if (here(s)) yes = true; }); return yes; }
    function goBack(s, v) {
      if (before.get(s) === v && !steps.some(function (d) { return d.has(s); })) before.delete(s);
      var k = keyIn(s); if (E.raw(k) === v) return 0;
      E.set(k, v); return 1;
    }
    function any(d) { var yes = false; d.forEach(function (v, s) { if (here(s)) yes = true; }); return yes; }
    function undo() {
      if (busy()) return false;
      var n = 0; newStep();
      for (var i = steps.length - 1; i >= 0 && n === 0; i--) {
        var d = steps[i]; if (d.size && !any(d)) continue;
        steps.splice(i, 1); d.forEach(function (v, s) { n += goBack(s, v); });
      }
      if (!n) before.forEach(function (v, s) { if (here(s)) { n += goBack(s, v); before.delete(s); } });
      say(canUndo() ? 'One step back. Hold Undo for everything' : 'Back to how it was');
      return true;
    }
    function undoAll() {
      if (busy()) return false;
      newStep(); steps = steps.filter(function (d) { return !any(d); });
      before.forEach(function (v, s) { if (here(s)) { goBack(s, v); before.delete(s); } });
      say('Everything is back to how it was');
      return true;
    }
    function putBack(c, part) {
      if (busy()) return false;
      keys(c, part).forEach(function (k) {
        var s = slot(k); if (!before.has(s)) return;
        E.set(k, before.get(s)); before.delete(s); steps.forEach(function (d) { d.delete(s); });
      });
      say(c.name + ' is back where it was');
      return true;
    }
    // hear the sound as it was before, press again for the changes; nothing can be moved in between
    function compare() {
      if (!E.fresh()) { busy(); return false; }
      if (after.size) {
        if (E.scene() !== compareScene) { say('Go back to Scene ' + (compareScene + 1) + ' first'); return false; }
        after.forEach(function (v, k) { E.set(k, v); }); after.clear(); say('Your changes are back'); return true;
      }
      compareScene = E.scene();
      before.forEach(function (old, s) {
        var k = keyIn(s); if (Math.floor(s / S32) !== compareScene + 1 && !isWave(k)) return;
        var cur = E.raw(k); if (cur < 0 || cur === old) return;
        after.set(k, cur); E.set(k, old);
      });
      say(after.size ? 'The sound before your changes' : 'Nothing changed in this Scene');
      return after.size > 0;
    }
    function scene(n) {
      if (!E.known) return false;
      if (after.size && n !== compareScene) { busy(); return false; }
      dropAll('Another Scene');
      return E.set(SCENE, n);
    }
    function mute(p, on) { if (busy() || !E.exists(p)) return false; stepOn('mute' + p); return change(partKey(p, MUTE), on ? 1 : 0); }
    function takeOut(p) { if (busy() || !E.exists(p)) return false; newStep(); return change(partKey(p, SWITCH), 0); }
    // all or nothing: half a shape in a Scene would be worse than none
    function keepScene(s) {
      if (busy()) return false;
      var ps = parts(), ok = [6, 7, 8, 10].every(function (k) { return E.raw(sceneKey(s, k)) >= 0; }) &&
        ps.every(function (p) { return FROM_PART.every(function (x, o) { return E.raw(scenePartKey(s, p, o)) >= 0; }); });
      if (!ok) { E.scenesMissing(); E.wantScenes(); say('Still reading the Scenes, try again in a moment'); return false; }
      newStep();
      ps.forEach(function (p) { FROM_PART.forEach(function (off, o) { var v = E.raw(partKey(p, off)); if (v >= 0) change(scenePartKey(s, p, o), v); }); });
      if (E.raw(SUPER) >= 0) change(sceneKey(s, 10), E.raw(SUPER));
      [6, 7, 8].forEach(function (k) { change(sceneKey(s, k), 1); });
      say('Scene ' + (s + 1) + ' keeps this shape. STORE on the MODX saves it');
      return true;
    }
    // one raw wave into every Element of a Part that sounds while a key is down; the filter, the swell and the room stay
    function elements(p) {
      return [0, 1, 2, 3, 4, 5, 6, 7].filter(function (e) { return E.raw(elemKey(e, p, 0)) === 1 && E.raw(elemKey(e, p, 12)) !== 2 && E.raw(elemKey(e, p, 3)) > 0; });
    }
    function putWave(p, no) {
      var es = elements(p); if (busy() || !es.length) return false;
      newStep(); es.forEach(function (e) { change(elemKey(e, p, 1), 0); change(elemKey(e, p, 3), no); });
      return true;
    }
    function ownWave(p) {
      if (busy()) return false;
      before.forEach(function (v, s) { var k = keyIn(s); if (!isWave(k) || ((k >> 8) & 15) !== p) return; E.set(k, v); before.delete(s); steps.forEach(function (d) { d.delete(s); }); });
      steps = steps.filter(function (d) { return d.size > 0; }); step = null;
      return true;
    }

    function newPart(p) {
      [before].concat(steps).forEach(function (d) { d.forEach(function (v, s) { if (ofPart(s, p)) d.delete(s); }); });
      after.forEach(function (v, k) { if (ofPart(k, p)) after.delete(k); });
      H.partsChanged = true; dropAll('Another sound in this Part');
    }
    function newSound() { before.clear(); after.clear(); steps = []; H.partsChanged = false; dropAll('Another sound'); }
    function unsaved() { return before.size > 0 || H.partsChanged; }

    H.keys = keys; H.parts = parts; H.why = why; H.busy = busy; H.say = say; H.grab = grab; H.by = by; H.drop = drop; H.turn = turn; H.put = put;
    H.undo = undo; H.undoAll = undoAll; H.canUndo = canUndo; H.putBack = putBack; H.compare = compare; H.comparing = function () { return after.size > 0; };
    H.scene = scene; H.mute = mute; H.takeOut = takeOut; H.keepScene = keepScene; H.elements = elements; H.putWave = putWave; H.ownWave = ownWave;
    H.newPart = newPart; H.newSound = newSound; H.unsaved = unsaved;
    H.shaped = function (p) { var yes = false; before.forEach(function (v, s) { if (ofPart(s, p)) yes = true; }); return yes; };
    H.wavesMoved = function (p) { var yes = false; before.forEach(function (v, s) { if (isWave(keyIn(s)) && ofPart(s, p)) yes = true; }); return yes; };
    H.steps = function () { return steps.length; };
    return H;
  }

  // ---- the MODX Wave app on this PC (its LINK.md, version 1). io: now(), socket(url) -> a WebSocket, changed(what),
  // dropped([g], why), yield() -> bool. The app keeps Undo and Compare; nothing here talks to the MODX.
  var URL = 'ws://127.0.0.1:4597';
  function link(io) {
    var ws = null, L = { up: false, opened: false, tried: false, controls: [], by: {}, head: null, vals: new Map(), note: null, ask: null, yielding: null };
    var late = new Map(), held = {}, said = 0, retry = 0, closeAt = 0;

    function bump(what) { if (io.changed) io.changed(what); }
    function send(o) {
      if (!ws || ws.readyState !== 1) return false;
      try { ws.send(JSON.stringify(o)); return true; } catch (e) { return false; }
    }
    function hello() { L.yielding = io.yield() === true; return send({ t: 'hello', v: 1, app: 'soundLAB', yield: L.yielding }); }
    function lost() {
      var was = L.up; ws = null; L.up = false; L.opened = false; L.head = null; L.vals.clear(); L.ask = null; late.clear();
      var g = Object.keys(held); held = {};
      if (g.length && io.dropped) io.dropped(g, 'The MODX Wave app is gone');
      L.tried = true; if (was) L.lostAt = io.now();
      bump('link');
    }
    function open() {
      if (ws) return;
      var s; try { s = io.socket(URL); } catch (e) { L.tried = true; bump('link'); return; }
      if (!s) { L.tried = true; bump('link'); return; }
      ws = s; closeAt = 0;
      s.onopen = function () { if (ws !== s) return; L.opened = true; hello(); };
      s.onmessage = function (ev) { if (ws === s) message(ev.data); };
      s.onclose = function () { if (ws === s) lost(); };
      s.onerror = function () { };
    }
    function close() { var s = ws; if (!s) return; try { s.close(); } catch (e) { } if (ws === s) lost(); }

    function message(data) {
      var m; try { m = JSON.parse(data); } catch (e) { return; }
      if (!m || typeof m !== 'object') return;
      switch (m.t) {
        case 'hello':
          if (m.v !== 1 || !Array.isArray(m.controls)) { close(); return; }
          L.controls = m.controls.filter(function (c) { return c && typeof c.id === 'string' && typeof c.min === 'number' && typeof c.max === 'number'; });
          L.by = {}; L.controls.forEach(function (c) { L.by[c.id] = c; });
          L.app = String(m.app || 'MODX Wave'); L.up = true; L.tried = true; retry = 0; bump('link'); break;
        case 'head': {
          var was = L.head; L.head = m; if (!Array.isArray(m.parts)) m.parts = [];
          if (was && (was.sound !== m.sound || was.scene !== m.scene) && L.ask) L.ask = null;
          bump('head'); break;
        }
        case 'vals':
          (Array.isArray(m.v) ? m.v : []).forEach(function (q) {
            var k = q[0] + ':' + q[1];
            // what the hand holds stays with the hand; the app's own word comes in when it lets go
            if (holds(q[0])) late.set(k, q[2]); else { late.delete(k); L.vals.set(k, q[2]); }
          });
          bump('vals'); break;
        case 'note': L.note = { text: String(m.text || ''), bad: !!m.bad, at: io.now() }; bump('note'); break;
        case 'ask': L.ask = { no: m.no, part: m.part || 0, why: String(m.why || ''), at: io.now() }; bump('ask'); break;
        case 'no': L.note = { text: String(m.why || 'That did not work'), bad: true, at: io.now() }; L.no = m.a; bump('note'); break;
        case 'drop': { var g = String(m.g); if (held[g]) { delete held[g]; settle(); if (io.dropped) io.dropped([g], String(m.why || '')); } break; }
        case 'pong': L.pong = io.now(); break;
      }
    }
    function holds(id) { return Object.keys(held).some(function (g) { return held[g].ids.indexOf(id) >= 0; }); }
    function settle() { late.forEach(function (v, k) { if (!holds(k.split(':')[0])) { L.vals.set(k, v); late.delete(k); } }); bump('vals'); }

    function get(id, p) { var v = L.vals.get(id + ':' + p); return v === undefined ? null : v; }
    function targets(part) { return part > 0 ? [part] : ((L.head && L.head.parts) || []).filter(function (q) { return !q.mute; }).map(function (q) { return q.p; }); }
    function clamp(c, v) { return Math.max(c.min, Math.min(c.max, v)); }
    function grab(g, ids, part) {
      if (!send({ t: 'grab', g: g, part: part, ids: ids })) return false;
      held[g] = { ids: ids, part: part, last: '', from: ids.map(function (id) { var c = L.by[id]; return !c ? [] : (c.whole ? [0] : targets(part)).map(function (p) { return [id + ':' + p, get(id, p)]; }); }) };
      return true;
    }
    function by(g, list) {
      var h = held[g]; if (!h) return false;
      list = list.map(function (n) { return Math.round(n) || 0; });
      if (list.join() === h.last) return true;
      h.last = list.join();
      h.from.forEach(function (f, i) { f.forEach(function (q) { if (q[1] !== null) L.vals.set(q[0], clamp(L.by[h.ids[i]], q[1] + list[i])); }); });
      bump('vals');
      return send({ t: 'pull', g: g, by: list });
    }
    function drop(g) { if (!held[g]) return; send({ t: 'drop', g: g }); delete held[g]; }
    // after a pull the app's last values come in within a moment; until then the screen keeps the hand's own
    function rest() { if (late.size && !Object.keys(held).length && ++said > 3) { said = 0; settle(); } }

    L.open = open; L.close = close; L.send = send; L.hello = hello; L.get = get; L.targets = targets; L.grab = grab; L.by_ = by; L.drop = drop; L.rest = rest; L.settle = settle;
    L.connected = function () { return !!ws; };
    L.holding = function () { return Object.keys(held).length > 0; };
    return L;
  }

  return {
    SCENE: SCENE, NAME: NAME, SUPER: SUPER, SWITCH: SWITCH, KEYB: KEYB, MUTE: MUTE, MAXP: MAXP, OWN: OWN, URL: URL,
    ONES: ONES, WHOLES: WHOLES, LIST: LIST, BY: BY, FROM_PART: FROM_PART,
    partKey: partKey, keyOf: keyOf, elemKey: elemKey, sceneKey: sceneKey, scenePartKey: scenePartKey, isWave: isWave, noScene: noScene,
    allowed: allowed, changeBytes: changeBytes, askBytes: askBytes, loadBytes: loadBytes, canLoad: canLoad,
    engine: engine, hands: hands, link: link
  };
});
