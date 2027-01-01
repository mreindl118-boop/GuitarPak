/* soundLAB Gear - BEAT PAD ENGINE (js/beatpad-engine.js)
 *
 * Everything the Beat Pad page (js/beatpad.js) SOUNDS and KEEPS, with no DOM:
 *   - the model (store bp.*): mode, bank, the sound on every pad, the
 *     recorded pattern, the settings
 *   - the sounds: a drum kit made here (OfflineAudioContext, no files) and
 *     the owner's own files, kept in IndexedDB 'soundlab-beatpad'
 *     (NEVER 'guitarlab-daw', the Studio's old database)
 *   - CLOCK SYNC: a sound with Sync on is stretched to the app tempo
 *     (met.bpm) without a pitch change (SLBeatDSP.stretch, off the main
 *     thread) and rendered again when the tempo moves
 *   - the transport: its own beat clock on the AudioContext clock, a 25 ms
 *     look-ahead scheduler, the pattern recorder (quantized, overdub, takes),
 *     loops that start on the bar, note repeat, the count-in on the app
 *     metronome (App.metronome)
 *   - expression: bend, vibrato, filter, reverb and delay sends
 *   - the optional MIDI out (App.midi.bindMusicalOutput; never a LUMI)
 *
 * NOTHING HERE RUNS AT BOOT: no audio context, no database, no sound until
 * the page is shown (show()) or a pad is hit.
 *
 * window.SLBeatEngine = App.beatEngine. Bus events for the page:
 *   bp:model   what the pads hold / mode / bank / settings changed
 *   bp:state   transport, record or repeat state changed
 *   bp:hit     {pad, bank, mode, vel, when, src: live|pattern|repeat|clip}
 *   bp:up      {pad}
 *   bp:count   {n, of, when} one count-in beat
 *   bp:render  {bank, pad, done} a clock-sync render started / finished
 *   bp:undo    {label}
 */
(function () {
  'use strict';

  var DSP = window.SLBeatDSP;
  var SR = 48000;                 // the kit and every decoded file (a live context resamples by itself)
  var MODES = ['drums', 'notes', 'chords', 'clips'];
  var BANKS = ['A', 'B', 'C', 'D'];
  var GRID = { '4': 1, '8': 0.5, '8t': 1 / 3, '16': 0.25, '16t': 1 / 6, '32': 0.125 }; // parts of a beat
  var QUANTS = ['8', '16', '16t', '32'];
  var RATES = ['4', '8', '8t', '16', '16t', '32'];
  var LOOK = 0.11, TICK_MS = 25, REP_LOOK = 0.06;
  // a pad hit by hand this close BEFORE its own hit in the loop is that hit, played a little early: one
  // sounds, not two. Kept short: 16ths at any tempo (and 32nds up to 210 BPM) are hits of their own.
  var FLAM = 0.035;
  var PAT_CH = 31;       // the voice channel of the loop's notes in the app's synth (pads use 1..18)
  var MAX_FILE = 80 * 1024 * 1024, MAX_SECONDS = 600, MAX_VOICES = 40;
  // pad numbers, as the controller sends them (the shared contract):
  //  1 LT  2 LB  3 L4  4 L5   5 X  6 Y  7 A  8 B   9 RT  10 RB  11 R4  12 R5
  // 13-18 = the LUMI zones 1-6
  var PAD_NAMES = ['', 'LT', 'LB', 'L4', 'L5', 'X', 'Y', 'A', 'B', 'RT', 'RB', 'R4', 'R5'];
  // low to high for Notes and Chords: each column bottom to top, left to right
  var NOTE_ORDER = [4, 3, 2, 1, 7, 8, 5, 6, 12, 11, 10, 9];

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function mod(a, n) { return ((a % n) + n) % n; }
  function clone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
  function key(bank, pad) { return bank + ':' + pad; }
  function emit(evt, d) { try { App.emit(evt, d || {}); } catch (e) { console.error(evt, e); } }
  // a port the Beat Pad never sends to: a LUMI or any other ROLI keyboard
  function lumiName(name) { return /lumi|roli|seaboard|lightpad|blocks?\b/i.test(name || ''); }

  // ======================================================================
  // THE KIT: 18 drum sounds made from oscillators and noise, rendered once
  // ======================================================================

  var KIT = [
    { id: 'kick', name: 'Kick', fam: 'kick', dur: 0.55, gm: 36 },
    { id: 'snare', name: 'Snare', fam: 'snare', dur: 0.42, gm: 38 },
    { id: 'clap', name: 'Clap', fam: 'clap', dur: 0.5, gm: 39 },
    { id: 'hat', name: 'Hat', fam: 'hat', dur: 0.16, gm: 42, choke: 'hat' },
    { id: 'openhat', name: 'Open hat', fam: 'hat', dur: 0.75, gm: 46, choke: 'hat' },
    { id: 'lowtom', name: 'Low tom', fam: 'tom', dur: 0.65, gm: 45 },
    { id: 'hitom', name: 'High tom', fam: 'tom', dur: 0.5, gm: 50 },
    { id: 'rim', name: 'Rim', fam: 'snare', dur: 0.16, gm: 37 },
    { id: 'crash', name: 'Crash', fam: 'cym', dur: 1.9, gm: 49 },
    { id: 'ride', name: 'Ride', fam: 'cym', dur: 1.3, gm: 51 },
    { id: 'shaker', name: 'Shaker', fam: 'hat', dur: 0.22, gm: 70 },
    { id: 'snap', name: 'Snap', fam: 'clap', dur: 0.26, gm: 75 },
    // the six extra sounds on the LUMI zones of bank A
    { id: 'sub', name: 'Sub kick', fam: 'kick', dur: 1.05, gm: 35 },
    { id: 'cowbell', name: 'Cowbell', fam: 'perc', dur: 0.4, gm: 56 },
    { id: 'clave', name: 'Clave', fam: 'perc', dur: 0.12, gm: 75 },
    { id: 'conga', name: 'Conga', fam: 'tom', dur: 0.4, gm: 63 },
    { id: 'tamb', name: 'Tambourine', fam: 'hat', dur: 0.4, gm: 54 },
    { id: 'block', name: 'Block', fam: 'perc', dur: 0.14, gm: 76 }
  ];
  var KIT_BY = {};
  KIT.forEach(function (k) { KIT_BY[k.id] = k; });
  // which kit sound sits on which pad of bank A
  var KIT_PADS = { 1: 'kick', 2: 'lowtom', 3: 'rim', 4: 'shaker', 5: 'clap', 6: 'crash', 7: 'snare', 8: 'snap',
    9: 'hat', 10: 'openhat', 11: 'hitom', 12: 'ride', 13: 'sub', 14: 'cowbell', 15: 'clave', 16: 'conga', 17: 'tamb', 18: 'block' };
  var FAM_DEG = { kick: 1, snare: 2, clap: 3, tom: 4, hat: 5, cym: 6, perc: 7 };

  function seeded(seed) {
    var s = (seed >>> 0) || 1;
    return function () { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2147483648 - 1; };
  }
  function noiseBuffer(oc, seconds, seed) {
    var n = Math.max(1, Math.round(seconds * oc.sampleRate)), b = oc.createBuffer(1, n, oc.sampleRate);
    var d = b.getChannelData(0), r = seeded(seed);
    for (var i = 0; i < n; i++) d[i] = r();
    return b;
  }
  function driveCurve(amount) {
    var n = 1024, c = new Float32Array(n);
    for (var i = 0; i < n; i++) { var x = i / (n - 1) * 2 - 1; c[i] = Math.tanh(x * amount) / Math.tanh(amount); }
    return c;
  }
  // an oscillator that sweeps f0 -> f1 and dies away
  function tone(oc, out, o) {
    var osc = oc.createOscillator(), g = oc.createGain(), at = o.at || 0;
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.f0, at);
    if (o.f1 && o.f1 !== o.f0) osc.frequency.exponentialRampToValueAtTime(o.f1, at + (o.sweep || 0.05));
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(o.f2, at + (o.sweep2 || 0.4));
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(o.gain, at + (o.attack || 0.001));
    if (o.hold) g.gain.setValueAtTime(o.gain, at + (o.attack || 0.001) + o.hold);
    g.gain.exponentialRampToValueAtTime(0.0001, at + (o.attack || 0.001) + (o.hold || 0) + o.decay);
    osc.connect(g);
    var dest = out;
    if (o.drive) { var sh = oc.createWaveShaper(); sh.curve = driveCurve(o.drive); sh.connect(out); dest = sh; }
    g.connect(dest);
    osc.start(at); osc.stop(at + (o.attack || 0.001) + (o.hold || 0) + o.decay + 0.02);
  }
  // filtered noise with its own level curve: pts = [[time, level], ...]
  function noise(oc, out, o) {
    var src = oc.createBufferSource(), g = oc.createGain(), last = src, at = o.at || 0;
    src.buffer = noiseBuffer(oc, (o.len || 0.5) + 0.02, o.seed || 7);
    (o.filters || []).forEach(function (f) {
      var bq = oc.createBiquadFilter();
      bq.type = f[0]; bq.frequency.value = f[1]; bq.Q.value = f[2] || 0.7;
      last.connect(bq); last = bq;
    });
    g.gain.setValueAtTime(0.0001, at);
    (o.pts || []).forEach(function (p) {
      var t = at + p[0], v = Math.max(0.0001, p[1]);
      if (p[2] === 'set') g.gain.setValueAtTime(v, t);
      else if (p[2] === 'lin') g.gain.linearRampToValueAtTime(v, t);
      else g.gain.exponentialRampToValueAtTime(v, t);
    });
    last.connect(g); g.connect(out);
    src.start(at);
  }
  // six detuned squares: the metal of hats and cymbals
  function metal(oc, out, mult, level) {
    var mix = oc.createGain();
    mix.gain.value = level / 6;
    [205.3, 304.4, 369.6, 522.7, 540, 800].forEach(function (f) {
      var o = oc.createOscillator();
      o.type = 'square'; o.frequency.value = f * mult;
      o.connect(mix); o.start(0);
    });
    mix.connect(out);
  }
  function chain(oc, out, filters, pts) {
    // returns the input of filters -> a gain with the level curve pts -> out
    var g = oc.createGain(), first = null, last = null;
    filters.forEach(function (f) {
      var bq = oc.createBiquadFilter();
      bq.type = f[0]; bq.frequency.value = f[1]; bq.Q.value = f[2] || 0.7;
      if (last) last.connect(bq); else first = bq;
      last = bq;
    });
    g.gain.setValueAtTime(0.0001, 0);
    pts.forEach(function (p) {
      var v = Math.max(0.0001, p[1]);
      if (p[2] === 'set') g.gain.setValueAtTime(v, p[0]);
      else if (p[2] === 'lin') g.gain.linearRampToValueAtTime(v, p[0]);
      else g.gain.exponentialRampToValueAtTime(v, p[0]);
    });
    if (last) last.connect(g); else first = g;
    g.connect(out);
    return first;
  }

  var BUILD = {
    kick: function (oc, out) {
      tone(oc, out, { f0: 168, f1: 52, sweep: 0.075, f2: 43, sweep2: 0.42, gain: 1, hold: 0.03, decay: 0.45, drive: 1.5 });
      noise(oc, out, { seed: 11, len: 0.03, filters: [['highpass', 2400]], pts: [[0, 0.32, 'set'], [0.014, 0.0001]] });
    },
    sub: function (oc, out) {
      tone(oc, out, { f0: 96, f1: 46, sweep: 0.09, f2: 41, sweep2: 0.7, gain: 1, hold: 0.08, decay: 0.9, drive: 1.2 });
      noise(oc, out, { seed: 12, len: 0.02, filters: [['highpass', 3000]], pts: [[0, 0.18, 'set'], [0.008, 0.0001]] });
    },
    snare: function (oc, out) {
      tone(oc, out, { type: 'triangle', f0: 196, f1: 172, sweep: 0.06, gain: 0.55, decay: 0.12 });
      tone(oc, out, { f0: 336, f1: 300, sweep: 0.04, gain: 0.26, decay: 0.07 });
      noise(oc, out, { seed: 21, len: 0.3, filters: [['highpass', 1400], ['peaking', 4200, 0.8]], pts: [[0, 0.85, 'set'], [0.02, 0.5], [0.2, 0.0001]] });
    },
    rim: function (oc, out) {
      tone(oc, out, { type: 'triangle', f0: 1760, gain: 0.5, decay: 0.022 });
      tone(oc, out, { type: 'square', f0: 482, gain: 0.3, decay: 0.035 });
      noise(oc, out, { seed: 22, len: 0.01, filters: [['highpass', 2000]], pts: [[0, 0.5, 'set'], [0.004, 0.0001]] });
    },
    clap: function (oc, out) {
      noise(oc, out, { seed: 31, len: 0.5, filters: [['bandpass', 1150, 0.9], ['highpass', 600]],
        pts: [[0, 0.9, 'set'], [0.009, 0.12], [0.011, 0.9, 'set'], [0.02, 0.12], [0.022, 0.9, 'set'], [0.031, 0.15], [0.033, 1, 'set'], [0.36, 0.0001]] });
    },
    snap: function (oc, out) {
      noise(oc, out, { seed: 32, len: 0.25, filters: [['bandpass', 2350, 3.2]],
        pts: [[0, 0.7, 'set'], [0.006, 0.05], [0.012, 1, 'set'], [0.15, 0.0001]] });
      tone(oc, out, { f0: 1900, f1: 1500, sweep: 0.02, gain: 0.18, decay: 0.025, at: 0.012 });
    },
    hat: function (oc, out) {
      var inp = chain(oc, out, [['highpass', 7000], ['bandpass', 10000, 0.6]], [[0, 1, 'set'], [0.05, 0.0001]]);
      metal(oc, inp, 1, 1.6);
      noise(oc, out, { seed: 41, len: 0.1, filters: [['highpass', 8500]], pts: [[0, 0.3, 'set'], [0.04, 0.0001]] });
    },
    openhat: function (oc, out) {
      var inp = chain(oc, out, [['highpass', 6500], ['bandpass', 9500, 0.6]], [[0, 1, 'set'], [0.08, 0.55], [0.6, 0.0001]]);
      metal(oc, inp, 1, 1.6);
      noise(oc, out, { seed: 42, len: 0.7, filters: [['highpass', 8000]], pts: [[0, 0.28, 'set'], [0.5, 0.0001]] });
    },
    shaker: function (oc, out) {
      noise(oc, out, { seed: 43, len: 0.22, filters: [['bandpass', 6500, 1.1], ['highpass', 3000]],
        pts: [[0, 0.02, 'set'], [0.03, 0.75, 'lin'], [0.17, 0.0001]] });
    },
    tamb: function (oc, out) {
      var inp = chain(oc, out, [['highpass', 7800]], [[0, 0.8, 'set'], [0.025, 0.2], [0.03, 0.75, 'set'], [0.055, 0.2], [0.06, 0.9, 'set'], [0.3, 0.0001]]);
      metal(oc, inp, 2.3, 1.2);
      noise(oc, inp, { seed: 44, len: 0.4, filters: [], pts: [[0, 0.5, 'set'], [0.39, 0.5, 'lin']] });
    },
    lowtom: function (oc, out) {
      tone(oc, out, { f0: 128, f1: 84, sweep: 0.13, gain: 1, hold: 0.02, decay: 0.48, drive: 1.1 });
      noise(oc, out, { seed: 51, len: 0.02, filters: [['lowpass', 1400]], pts: [[0, 0.25, 'set'], [0.008, 0.0001]] });
    },
    hitom: function (oc, out) {
      tone(oc, out, { f0: 238, f1: 166, sweep: 0.1, gain: 1, hold: 0.015, decay: 0.34, drive: 1.1 });
      noise(oc, out, { seed: 52, len: 0.02, filters: [['lowpass', 2200]], pts: [[0, 0.22, 'set'], [0.007, 0.0001]] });
    },
    conga: function (oc, out) {
      tone(oc, out, { f0: 372, f1: 302, sweep: 0.05, gain: 0.9, decay: 0.24 });
      noise(oc, out, { seed: 53, len: 0.02, filters: [['bandpass', 3000, 1.2]], pts: [[0, 0.5, 'set'], [0.007, 0.0001]] });
    },
    crash: function (oc, out) {
      var inp = chain(oc, out, [['highpass', 4500]], [[0, 0.0001, 'set'], [0.002, 1, 'lin'], [0.12, 0.6], [1.75, 0.0001]]);
      metal(oc, inp, 1.37, 1.3);
      noise(oc, inp, { seed: 61, len: 1.9, filters: [['highpass', 6000]], pts: [[0, 0.7, 'set'], [1.85, 0.7, 'lin']] });
    },
    ride: function (oc, out) {
      var inp = chain(oc, out, [['bandpass', 8500, 0.8], ['highpass', 5000]], [[0, 0.9, 'set'], [0.05, 0.45], [1.15, 0.0001]]);
      metal(oc, inp, 1.93, 1.4);
      tone(oc, out, { f0: 5230, gain: 0.12, decay: 0.3 });
      tone(oc, out, { f0: 7420, gain: 0.07, decay: 0.2 });
    },
    cowbell: function (oc, out) {
      var inp = chain(oc, out, [['bandpass', 2640, 1.4]], [[0, 1, 'set'], [0.03, 0.32], [0.34, 0.0001]]);
      [540, 800].forEach(function (f) {
        var o = oc.createOscillator(), g = oc.createGain();
        o.type = 'square'; o.frequency.value = f; g.gain.value = 0.6;
        o.connect(g); g.connect(inp); o.start(0);
      });
    },
    clave: function (oc, out) {
      tone(oc, out, { type: 'triangle', f0: 2500, gain: 0.9, decay: 0.045 });
      tone(oc, out, { f0: 5010, gain: 0.12, decay: 0.02 });
    },
    block: function (oc, out) {
      tone(oc, out, { f0: 1050, gain: 0.8, decay: 0.05 });
      tone(oc, out, { f0: 1582, gain: 0.4, decay: 0.035 });
      noise(oc, out, { seed: 71, len: 0.01, filters: [['bandpass', 1800, 2]], pts: [[0, 0.3, 'set'], [0.004, 0.0001]] });
    }
  };

  function renderKitSound(spec) {
    var OC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    var n = Math.round(spec.dur * SR), oc = new OC(1, n, SR), out = oc.createGain();
    out.connect(oc.destination);
    BUILD[spec.id](oc, out);
    return oc.startRendering().then(function (buf) {
      var d = buf.getChannelData(0), pk = 0, i;
      for (i = 0; i < n; i++) { var v = Math.abs(d[i]); if (v > pk) pk = v; }
      var g = pk > 0 ? 0.9 / pk : 1, tail = Math.round(SR * 0.006);
      for (i = 0; i < n; i++) d[i] *= g;
      for (i = 0; i < tail; i++) d[n - 1 - i] *= i / tail; // the end always reaches zero
      return buf;
    });
  }

  // ======================================================================
  // THE SOUND STORE: IndexedDB 'soundlab-beatpad', the file bytes by id
  // ======================================================================

  var DB_NAME = 'soundlab-beatpad', DB_STORE = 'samples';
  var dbP = null, dbBad = false;
  function db() {
    if (dbP) return dbP;
    dbP = new Promise(function (resolve, reject) {
      if (!window.indexedDB) { reject(new Error('no IndexedDB')); return; }
      var rq = indexedDB.open(DB_NAME, 1);
      rq.onupgradeneeded = function () {
        if (!rq.result.objectStoreNames.contains(DB_STORE)) rq.result.createObjectStore(DB_STORE, { keyPath: 'id' });
      };
      rq.onsuccess = function () { resolve(rq.result); };
      rq.onerror = function () { reject(rq.error || new Error('IndexedDB failed')); };
      rq.onblocked = function () { reject(new Error('IndexedDB blocked')); };
    }).catch(function (err) { dbBad = true; throw err; });
    return dbP;
  }
  function dbDo(mode, fn) {
    return db().then(function (d) {
      return new Promise(function (resolve, reject) {
        var tx = d.transaction(DB_STORE, mode), rq = fn(tx.objectStore(DB_STORE));
        tx.oncomplete = function () { resolve(rq && rq.result); };
        tx.onerror = tx.onabort = function () { reject(tx.error || new Error('IndexedDB write failed')); };
      });
    });
  }
  var store = {
    put: function (rec) { return dbDo('readwrite', function (s) { return s.put(rec); }); },
    get: function (id) { return dbDo('readonly', function (s) { return s.get(id); }); },
    del: function (id) { return dbDo('readwrite', function (s) { return s.delete(id); }); },
    keys: function () { return dbDo('readonly', function (s) { return s.getAllKeys(); }); }
  };

  // ======================================================================
  // MODEL
  // ======================================================================

  var DEF_SET = { quant: '16', rep: '16', repOn: false, launch: 'bar', click: true, bend: 2, zones: 4, lumi: 'pads', voice: 'keys', rumble: true };
  var DEF_MIDI = { out: '', name: '', notes: true, drums: false, both: false };
  var M = { mode: 'drums', bank: 0, reg: { notes: 1, chords: 1 }, slots: {}, pat: { bars: 2, events: [] }, set: clone(DEF_SET), midi: clone(DEF_MIDI) };
  var loaded = false;

  function kitSlot(id) {
    var k = KIT_BY[id];
    return { id: 'kit:' + id, name: k.name, vol: 1, pitch: 0, start: 0, end: null, sync: false, bars: 1, auto: true };
  }
  function kitSlots() {
    var out = {};
    Object.keys(KIT_PADS).forEach(function (p) { out[key(0, p)] = kitSlot(KIT_PADS[p]); });
    return out;
  }
  function cleanSlot(s) {
    if (!s || typeof s !== 'object' || typeof s.id !== 'string') return null;
    if (s.id.indexOf('kit:') === 0 && !KIT_BY[s.id.slice(4)]) return null;
    return {
      id: s.id,
      name: String(s.name || 'Sound').slice(0, 40),
      vol: clamp(+s.vol || 0, 0, 1.5) || 1,
      pitch: clamp(Math.round(+s.pitch || 0), -12, 12),
      start: Math.max(0, +s.start || 0),
      end: s.end == null ? null : Math.max(0, +s.end || 0),
      sync: !!s.sync,
      bars: [1, 2, 4, 8].indexOf(+s.bars) !== -1 ? +s.bars : 1,
      auto: s.auto !== false
    };
  }
  function loadModel() {
    if (loaded) return;
    loaded = true;
    var S = App.store;
    M.mode = MODES.indexOf(S.get('bp.mode', 'drums')) !== -1 ? S.get('bp.mode', 'drums') : 'drums';
    M.bank = clamp(parseInt(S.get('bp.bank', 0), 10) || 0, 0, 3);
    var reg = S.get('bp.reg', null) || {};
    M.reg = { notes: clamp(reg.notes == null ? 1 : parseInt(reg.notes, 10) || 0, 0, 3), chords: clamp(reg.chords == null ? 1 : parseInt(reg.chords, 10) || 0, 0, 3) };
    var raw = S.get('bp.slots', null);
    if (raw && typeof raw === 'object') {
      M.slots = {};
      Object.keys(raw).forEach(function (k) {
        var m = /^([0-3]):(\d+)$/.exec(k), s = cleanSlot(raw[k]);
        if (m && s && +m[2] >= 1 && +m[2] <= 18) M.slots[k] = s;
      });
    } else M.slots = kitSlots();
    var pat = S.get('bp.pat', null) || {};
    M.pat = { bars: [1, 2, 4].indexOf(+pat.bars) !== -1 ? +pat.bars : 2, events: [] };
    (Array.isArray(pat.events) ? pat.events : []).slice(0, 2000).forEach(function (e) {
      if (!e || !(e.b >= 0) || !(e.pad >= 1 && e.pad <= 18) || MODES.indexOf(e.mode) === -1) return;
      M.pat.events.push({ b: +e.b, pad: +e.pad, bank: clamp(+e.bank || 0, 0, 3), mode: e.mode, vel: clamp(Math.round(+e.vel || 100), 1, 127), len: Math.max(0.05, +e.len || 0.25) });
    });
    var set = S.get('bp.set', null) || {};
    M.set = clone(DEF_SET);
    if (QUANTS.indexOf(set.quant) !== -1) M.set.quant = set.quant;
    if (RATES.indexOf(set.rep) !== -1) M.set.rep = set.rep;
    M.set.repOn = !!set.repOn;
    M.set.launch = set.launch === 'beat' ? 'beat' : 'bar';
    M.set.click = set.click !== false;
    M.set.bend = set.bend === 12 ? 12 : 2;
    M.set.zones = [4, 5, 6].indexOf(+set.zones) !== -1 ? +set.zones : 4;
    M.set.lumi = set.lumi === 'synth' ? 'synth' : 'pads';   // what the LUMI's keys are on this page
    M.set.voice = typeof set.voice === 'string' ? set.voice : 'keys';
    M.set.rumble = set.rumble !== false;
    var mi = S.get('bp.midi', null) || {};
    M.midi = { out: typeof mi.out === 'string' ? mi.out : '', name: typeof mi.name === 'string' ? mi.name : '', notes: mi.notes !== false, drums: !!mi.drums, both: !!mi.both };
  }
  var saveT = {};
  function save(what) {
    // slots and the pattern change many times in one drag: one write, a moment later
    clearTimeout(saveT[what]);
    saveT[what] = setTimeout(function () { saveNow(what); }, what === 'slots' || what === 'pat' ? 250 : 0);
  }
  function saveNow(what) {
    clearTimeout(saveT[what]);
    var S = App.store;
    if (what === 'slots') S.set('bp.slots', M.slots);
    else if (what === 'pat') S.set('bp.pat', M.pat);
    else if (what === 'set') S.set('bp.set', M.set);
    else if (what === 'midi') S.set('bp.midi', M.midi);
    else if (what === 'mode') S.set('bp.mode', M.mode);
    else if (what === 'bank') { S.set('bp.bank', M.bank); S.set('bp.reg', M.reg); }
  }
  function flushSaves() { Object.keys(saveT).forEach(function (w) { if (saveT[w]) saveNow(w); saveT[w] = 0; }); }

  function curBank() { return M.mode === 'notes' || M.mode === 'chords' ? M.reg[M.mode] : M.bank; }
  function setBank(i) {
    i = clamp(i | 0, 0, 3);
    if (i === curBank()) return false;
    if (M.mode === 'notes' || M.mode === 'chords') M.reg[M.mode] = i; else M.bank = i;
    save('bank');
    emit('bp:model', { what: 'bank' });
    return true;
  }
  function setMode(m) {
    if (MODES.indexOf(m) === -1 || m === M.mode) return false;
    releaseAll();
    M.mode = m;
    save('mode');
    emit('bp:model', { what: 'mode' });
    return true;
  }
  function setSetting(name, value) {
    if (!(name in DEF_SET)) return false;
    M.set[name] = value;
    save('set');
    if (name === 'voice') dropSynth();
    emit('bp:model', { what: 'set', name: name });
    return true;
  }

  // ======================================================================
  // SOUNDS IN MEMORY
  // ======================================================================

  var samples = {};   // id -> {id, name, kit, buf, dur, onset (s), peaks, p (loading promise)}
  var kitP = null;

  function ensureKit() {
    if (kitP) return kitP;
    kitP = Promise.all(KIT.map(function (spec) {
      return renderKitSound(spec).then(function (buf) {
        samples['kit:' + spec.id] = { id: 'kit:' + spec.id, name: spec.name, kit: spec, buf: buf, dur: buf.duration, onset: 0, peaks: null };
      });
    })).then(function () { emit('bp:model', { what: 'kit' }); });
    return kitP;
  }
  function decode(bytes) {
    var OC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    var oc = new OC(2, 1, SR);
    return new Promise(function (resolve, reject) {
      var p = null;
      try { p = oc.decodeAudioData(bytes, resolve, reject); } catch (err) { reject(err); return; }
      if (p && typeof p.then === 'function') p.then(resolve, reject);
    });
  }
  function chansOf(buf, from, to) {
    var out = [];
    for (var c = 0; c < buf.numberOfChannels; c++) {
      var d = buf.getChannelData(c);
      out.push(from == null ? d : d.subarray(from, to));
    }
    return out;
  }
  function analyse(smp) {
    smp.dur = smp.buf.duration;
    smp.onset = smp.kit ? 0 : DSP.firstOnset(chansOf(smp.buf), smp.buf.sampleRate) / smp.buf.sampleRate;
    smp.peaks = null;
  }
  function peaksOf(smp) {
    if (!smp.peaks) smp.peaks = DSP.peaks(chansOf(smp.buf), 256);
    return smp.peaks;
  }
  // the sound with this id, decoded (the kit, or a file from the database)
  function loadSample(id) {
    var s = samples[id];
    if (s && s.buf) return Promise.resolve(s);
    if (s && s.p) return s.p;
    if (id.indexOf('kit:') === 0) return ensureKit().then(function () { return samples[id]; });
    s = samples[id] = samples[id] || { id: id, name: '', buf: null };
    s.p = store.get(id).then(function (rec) {
      if (!rec || !rec.data) throw new Error('missing');
      s.name = rec.name || s.name;
      return decode(rec.data.slice(0));
    }).then(function (buf) {
      s.buf = buf; s.p = null; s.missing = false;
      analyse(s);
      emit('bp:model', { what: 'sample', id: id });
      return s;
    }).catch(function (err) {
      s.p = null; s.missing = true;
      emit('bp:model', { what: 'sample', id: id });
      throw err;
    });
    return s.p;
  }
  // free the decoded audio of sounds no pad uses (a big file is tens of MB)
  function trimMemory() {
    var used = {};
    Object.keys(M.slots).forEach(function (k) { used[M.slots[k].id] = true; });
    Object.keys(samples).forEach(function (id) {
      if (used[id] || samples[id].kit || samples[id].p || samples[id].unsaved) return;
      samples[id].buf = null; samples[id].peaks = null;
    });
  }
  // at the start of a visit: files in the database that no pad points to are
  // left-overs of an earlier visit (the undo list does not outlive a reload)
  function sweepStore() {
    var used = {};
    Object.keys(M.slots).forEach(function (k) { used[M.slots[k].id] = true; });
    return store.keys().then(function (ids) {
      return Promise.all((ids || []).filter(function (id) { return !used[id] && !samples[id]; }).map(function (id) { return store.del(id); }));
    }).catch(function () { /* no database: sounds live for this visit only */ });
  }
  var uidN = 0;
  function uid() { return 's' + Date.now().toString(36) + (uidN++).toString(36) + Math.floor(Math.random() * 1e6).toString(36); }
  function niceName(fileName) {
    var n = String(fileName || 'Sound').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_]+/g, ' ').trim();
    return (n || 'Sound').slice(0, 40);
  }
  // a file the owner dropped -> a decoded sound, kept in the database
  function addFile(file) {
    if (!file) return Promise.reject(new Error('No file.'));
    if (file.size > MAX_FILE) return Promise.reject(new Error('That file is too big for a pad (80 MB at most).'));
    var id = uid(), name = niceName(file.name), bytes = null;
    return Promise.resolve(file.arrayBuffer ? file.arrayBuffer() : new Response(file).arrayBuffer()).then(function (ab) {
      bytes = ab;
      return decode(ab.slice(0));
    }).then(function (buf) {
      if (buf.duration > MAX_SECONDS) throw new Error('That sound is too long for a pad (10 minutes at most).');
      if (!(buf.length > 8)) throw new Error('That file has no sound in it.');
      var s = samples[id] = { id: id, name: name, buf: buf };
      analyse(s);
      return store.put({ id: id, name: name, type: file.type || '', data: bytes, added: Date.now() }).then(function () { return s; }, function () {
        s.unsaved = true; // no database here: the sound lives until the page is closed
        return s;
      });
    }, function (err) {
      if (err && /too (big|long)|no sound/.test(err.message || '')) throw err;
      throw new Error('soundLAB cannot read that file. Use a WAV, MP3 or M4A sound.');
    });
  }

  // ======================================================================
  // AUDIO GRAPH: pads -> filter -> out, with a reverb and a delay send
  // ======================================================================

  var G = null;          // {ctx, in, filter, out, revSend, dlySend, delay, dlyFb, vibLfo, vibGain}
  var X = { bend: 0, wide: 0, vib: 0, cutoff: 1, res: 0, rev: 0, dly: 0, fb: 0 }; // expression, live
  var synth = null, synthId = null, synthParams = null;

  function audio() {
    var c = null;
    try { c = App.getAudio(); } catch (e) { return null; }
    if (!c) return null;
    if (G && G.ctx === c) return c;
    G = { ctx: c };
    G.in = c.createGain();
    G.filter = c.createBiquadFilter();
    G.filter.type = 'lowpass'; G.filter.frequency.value = 20000; G.filter.Q.value = 0.7;
    G.out = c.createGain(); G.out.gain.value = 0.9;
    G.in.connect(G.filter); G.filter.connect(G.out); G.out.connect(c.destination);
    G.revSend = c.createGain(); G.revSend.gain.value = 0;
    G.conv = c.createConvolver(); G.conv.buffer = reverbIR(c);
    G.filter.connect(G.revSend); G.revSend.connect(G.conv); G.conv.connect(G.out);
    G.dlySend = c.createGain(); G.dlySend.gain.value = 0;
    G.delay = c.createDelay(2.5); G.delay.delayTime.value = delayTime();
    G.dlyTone = c.createBiquadFilter(); G.dlyTone.type = 'lowpass'; G.dlyTone.frequency.value = 3600;
    G.dlyFb = c.createGain(); G.dlyFb.gain.value = 0.36;
    G.filter.connect(G.dlySend); G.dlySend.connect(G.delay); G.delay.connect(G.dlyTone);
    G.dlyTone.connect(G.out); G.dlyTone.connect(G.dlyFb); G.dlyFb.connect(G.delay);
    G.vibLfo = c.createOscillator(); G.vibLfo.frequency.value = 5.6;
    G.vibGain = c.createGain(); G.vibGain.gain.value = 0;
    G.vibLfo.connect(G.vibGain); G.vibLfo.start();
    return c;
  }
  function reverbIR(c) {
    var secs = 1.7, n = Math.round(secs * c.sampleRate), b = c.createBuffer(2, n, c.sampleRate);
    for (var ch = 0; ch < 2; ch++) {
      var d = b.getChannelData(ch), r = seeded(ch ? 9001 : 4201);
      for (var i = 0; i < n; i++) d[i] = r() * Math.pow(1 - i / n, 2.6) * (i < 200 ? i / 200 : 1) * 0.6;
    }
    return b;
  }
  function delayTime() { return clamp(0.75 * 60 / T.bpm, 0.05, 2.4); } // a dotted eighth
  function ready() { return !!(G && G.ctx && G.ctx.state === 'running'); }

  function getSynth() {
    if (!G) return null;
    var want = (window.DAW && DAW.synthPreset && DAW.synthPreset(M.set.voice)) ? M.set.voice : 'keys';
    if (synth && synthId === want) return synth;
    dropSynth();
    var pr = window.DAW && DAW.synthPreset && DAW.synthPreset(want);
    if (!pr || !DAW.createSynth) return null;
    synthParams = clone(pr.params);
    synthParams.lfo = { rate: 5.6, depth: 0, target: 'pitch' };
    synth = DAW.createSynth(G.ctx, synthParams);
    synth.output.connect(G.in);
    synthId = want;
    return synth;
  }
  function dropSynth() {
    if (!synth) return;
    try { synth.dispose(); } catch (e) { /* its graph is gone already */ }
    synth = null; synthId = null;
  }

  // expression: the sticks and touch pads (or anything else) set these live
  var vibSent = -1;
  function expr(p) {
    if (!p) return clone(X);
    var c = G && G.ctx, now = c ? c.currentTime : 0, k;
    for (k in p) if (k in X && typeof p[k] === 'number' && isFinite(p[k])) X[k] = p[k];
    X.bend = clamp(X.bend, -1, 1); X.wide = clamp(X.wide, -1, 1); X.vib = clamp(X.vib, 0, 1);
    X.cutoff = clamp(X.cutoff, 0, 1); X.res = clamp(X.res, 0, 1); X.rev = clamp(X.rev, 0, 1); X.dly = clamp(X.dly, 0, 1); X.fb = clamp(X.fb, 0, 1);
    if (!c) return clone(X);
    if ('bend' in p || 'wide' in p) {
      var semis = bendSemis();
      // samples (drum hits, one-shots) are not notes: they bend as played, lock or no lock
      voices.forEach(function (v) { if (v.bendable && v.src.detune) v.src.detune.setTargetAtTime(semis * 100, now, 0.012); });
      synthBend(true);
      midiBend(false);
    }
    if ('vib' in p) {
      var cents = Math.round(X.vib * 70);
      G.vibGain.gain.setTargetAtTime(cents, now, 0.03);
      if (synth && cents !== vibSent) { vibSent = cents; synthParams.lfo.depth = cents; synth.update(synthParams); }
    }
    if ('cutoff' in p || 'res' in p) {
      G.filter.frequency.setTargetAtTime(80 * Math.pow(250, X.cutoff), now, 0.02);
      G.filter.Q.setTargetAtTime(0.7 + X.res * 11, now, 0.02);
    }
    if ('rev' in p) G.revSend.gain.setTargetAtTime(X.rev * 0.65, now, 0.03);
    if ('dly' in p) G.dlySend.gain.setTargetAtTime(X.dly * 0.6, now, 0.03);
    if ('fb' in p) G.dlyFb.gain.setTargetAtTime(0.36 + X.fb * 0.4, now, 0.03);
    return clone(X);
  }
  function bendSemis() { return X.bend * M.set.bend + X.wide * 12; }

  // THE BEND UNDER SCALE LOCK (the app's rule since 2.7.5, js/midi.js SCALE GLIDE; the owner: "let the
  // bend glide to the next available note in scale"): with the lock on, a bent NOTE never rests on a
  // pitch outside the scale. Every sounding note of the app's synth gets its own bend, from its own
  // pitch to the scale note that bend reaches (App.midi.scaleBend), and glides there: a C major chord
  // pushed one half step up becomes D minor, not C sharp major. Lock off = the bend as played.
  var BEND_GLIDE = 0.09;         // seconds a note takes to the next scale note
  var bendAims = {};             // 'channel:pitch' -> the half steps that voice rests on (scaleBend keeps
                                 // a bend held on the line between two notes from warbling)
  function bendLocked() { return !!(App.scaleLock && App.scaleLock.on && App.midi && App.midi.scaleBend); }
  function voiceBend(pitch, ch) {
    var semis = bendSemis();
    if (!semis) return 0;
    var k = ch + ':' + pitch, to = App.midi.scaleBend(pitch, semis, null, bendAims[k]);
    bendAims[k] = to;
    return to;
  }
  // glide: a stick that moved (the notes slide to their new place); none: a note that starts now
  // starts where the stick already is
  function synthBend(glide) {
    var semis = bendSemis();
    if (!semis) bendAims = {};
    if (!synth) return;
    if (bendLocked()) synth.pitchBend(voiceBend, 0, glide ? BEND_GLIDE : 0);
    else synth.pitchBend(semis, 0);
  }

  // ======================================================================
  // VOICES: one playing piece of a sample
  // ======================================================================

  var voices = [];
  var log = [];          // what was sounded, for the page's hit lights and the tests
  function note(entry) { log.push(entry); if (log.length > 400) log.splice(0, log.length - 400); return entry; }
  // The loop, a loop's next round and note repeat hand their hits on a little AHEAD of their time. A hit
  // that is taken back before it sounds (Stop, the pad let go, a hit that stood in for it) gets
  // cancelled = true on its log entry: it is not sent to a MIDI output and the page does not light it.
  var fired = null;      // the log entry of the hit started last (fireSlot and startNotes set it)

  function playBuffer(o) {
    var c = G.ctx, src = c.createBufferSource(), gn = c.createGain();
    var t = Math.max(o.when, c.currentTime), rate = o.rate || 1, len = o.dur / rate;
    src.buffer = o.buf;
    src.playbackRate.value = rate;
    if (o.fadeIn) { gn.gain.setValueAtTime(0, t); gn.gain.linearRampToValueAtTime(o.gain, t + 0.0008); }
    else gn.gain.setValueAtTime(o.gain, t);
    if (o.fadeOut && len > 0.012) { gn.gain.setValueAtTime(o.gain, t + len - 0.004); gn.gain.linearRampToValueAtTime(0, t + len); }
    src.connect(gn); gn.connect(G.in);
    var v = { src: src, gn: gn, t0: t, end: t + len, bank: o.bank, pad: o.pad, kind: o.kind, group: o.group || null, bendable: !!o.bendable, done: false, gain: o.gain };
    if (v.bendable && src.detune) {
      src.detune.value = bendSemis() * 100;
      try { G.vibGain.connect(src.detune); v.vib = true; } catch (e) { /* no detune input here */ }
    }
    src.onended = function () {
      v.done = true;
      if (v.vib) { try { G.vibGain.disconnect(src.detune); } catch (e) { /* gone */ } }
      try { gn.disconnect(); } catch (e2) { /* gone */ }
      var i = voices.indexOf(v);
      if (i !== -1) voices.splice(i, 1);
    };
    src.start(t, o.offset || 0, o.dur);
    voices.push(v);
    if (voices.length > MAX_VOICES) {
      // the oldest one that sounds gives way (one that is only scheduled so far is a hit still to come)
      for (var n = 0; n < voices.length; n++) {
        if (!voices[n].fading && voices[n].t0 <= c.currentTime) { fadeVoice(voices[n], c.currentTime, 0.01); break; }
      }
    }
    return v;
  }
  function fadeVoice(v, at, secs) {
    if (!v || v.done) return;
    var c = G.ctx, t = Math.max(at, c.currentTime);
    if (v.fading && !(t < v.fadeAt - 0.001)) return;   // it is already on its way down by then
    if (v.t0 > t + 0.0005) { killVoice(v); return; }   // only scheduled so far: it never sounds
    v.fading = true;
    v.fadeAt = t;
    try {
      // hold where the level is now (a fade of its own may be under way), then down
      if (v.gn.gain.cancelAndHoldAtTime) v.gn.gain.cancelAndHoldAtTime(t); else v.gn.gain.cancelScheduledValues(t);
      v.gn.gain.setTargetAtTime(0, t, Math.max(0.001, secs / 4));
      v.src.stop(t + secs + 0.02);
    } catch (e) { /* already stopped */ }
  }
  // a voice that was scheduled and has not started: silent for good (a fade would let its first
  // milliseconds through, because its level is only set at its start)
  function killVoice(v) {
    if (!v || v.done) return;
    v.fading = true;
    v.fadeAt = 0;
    v.killed = true;
    if (v.note) v.note.cancelled = true;
    var now = G.ctx.currentTime;
    try { v.gn.gain.cancelScheduledValues(0); v.gn.gain.setValueAtTime(0, now); } catch (e) { /* gone */ }
    try { v.src.stop(now); } catch (e2) { /* already stopped */ }
  }
  function velGain(vel) { return Math.pow(clamp(vel, 1, 127) / 127, 1.5); }

  // the part of a sound a pad plays: from the beat start marker to the end handle
  function region(slot, smp) {
    var s0 = clamp(slot.start || 0, 0, Math.max(0, smp.dur - 0.01));
    var s1 = slot.end == null ? smp.dur : clamp(slot.end, s0 + 0.01, smp.dur);
    return { s0: s0, s1: s1, dur: s1 - s0 };
  }

  // ---- clock sync: the stretched copy of a synced pad ---------------------

  var renders = {};      // "bank:pad" -> {sig, buf, bpm, rate, direct, clickIn, clickOut, pendingSig}
  var renderCount = 0, rendering = 0, renderT = null;

  function target(slot, smp) {
    var reg = region(slot, smp), r = Math.pow(2, (slot.pitch || 0) / 12);
    var secs = slot.bars * T.bpb * 60 / T.bpm;                 // how long it must last now
    var n = Math.round(reg.dur * SR), outLen = Math.max(64, Math.round(secs * r * SR));
    return { reg: reg, r: r, n: n, outLen: outLen, secs: secs, bpm: T.bpm, direct: Math.abs(outLen - n) / n < 0.0015,
      sig: [slot.id, Math.round(reg.s0 * SR), n, outLen].join('|') };
  }
  function edge(chans, at) {
    var m = 0;
    for (var c = 0; c < chans.length; c++) { var v = Math.abs(chans[c][at] || 0); if (v > m) m = v; }
    return m > 0.02;
  }
  // make sure the pad's stretched copy fits the tempo; returns what can be played NOW
  function syncRender(bank, pad) {
    var k = key(bank, pad), slot = M.slots[k], smp = slot && samples[slot.id];
    if (!slot || !slot.sync || !smp || !smp.buf) return null;
    var tg = target(slot, smp), e = renders[k] || (renders[k] = {});
    if (e.sig !== tg.sig && e.pendingSig !== tg.sig) {
      if (tg.direct) {
        // already the right length: the sound itself, no copy
        e.sig = tg.sig; e.buf = null; e.direct = true; e.bpm = tg.bpm; e.rate = tg.r; e.pendingSig = null;
        var all = chansOf(smp.buf), i0 = Math.round(tg.reg.s0 * SR);
        e.clickIn = !smp.kit && edge(all, i0); e.clickOut = edge(all, Math.min(smp.buf.length - 1, i0 + tg.n - 1));
      } else {
        e.pendingSig = tg.sig;
        rendering++;
        emit('bp:render', { bank: bank, pad: pad, done: false });
        var a = Math.round(tg.reg.s0 * SR), src = chansOf(smp.buf, a, Math.min(smp.buf.length, a + tg.n));
        DSP.stretchAsync(src, tg.outLen, SR).then(function (out) {
          rendering--;
          if (e.pendingSig !== tg.sig || renders[k] !== e) { emit('bp:render', { bank: bank, pad: pad, done: true, stale: true }); return; }
          var buf = new AudioBuffer({ length: tg.outLen, numberOfChannels: out.length, sampleRate: SR });
          out.forEach(function (d, ch) { buf.copyToChannel(d, ch); });
          e.sig = tg.sig; e.buf = buf; e.direct = false; e.bpm = tg.bpm; e.rate = tg.r; e.pendingSig = null;
          e.clickIn = edge(out, 0); e.clickOut = edge(out, tg.outLen - 1);
          renderCount++;
          emit('bp:render', { bank: bank, pad: pad, done: true });
        }, function () {
          rendering--; e.pendingSig = null;
          emit('bp:render', { bank: bank, pad: pad, done: true, failed: true });
        });
      }
    }
    return { e: e, tg: tg, slot: slot, smp: smp };
  }
  // what to hand to a BufferSource for this synced pad at the tempo of now
  function syncPlan(bank, pad) {
    var s = syncRender(bank, pad);
    if (!s) return null;
    var e = s.e, tg = s.tg;
    if (e.sig && e.buf && !e.direct) {
      // a stretched copy (for this tempo, or still the last one: then a touch faster / slower until the new one is in)
      return { buf: e.buf, offset: 0, dur: e.buf.duration, rate: e.rate * (T.bpm / e.bpm), bpm: e.bpm, base: e.rate, fadeIn: e.clickIn, fadeOut: e.clickOut, exact: e.sig === tg.sig };
    }
    // the sound itself, played so it lasts the right time (pitch follows until the copy is in)
    var rate = tg.reg.dur / tg.secs;
    return { buf: s.smp.buf, offset: tg.reg.s0, dur: tg.reg.dur, rate: rate, bpm: T.bpm, base: rate, fadeIn: !!e.clickIn, fadeOut: e.direct ? !!e.clickOut : true, exact: !!e.direct && e.sig === tg.sig };
  }
  function dropRender(bank, pad) { delete renders[key(bank, pad)]; }
  function renderAll() {
    Object.keys(M.slots).forEach(function (k) {
      if (!M.slots[k].sync) return;
      var p = k.split(':');
      syncRender(+p[0], +p[1]);
    });
  }
  function renderSoon(ms) {
    clearTimeout(renderT);
    renderT = setTimeout(renderAll, ms == null ? 280 : ms);
  }

  // ---- one hit of a pad's sound --------------------------------------------

  function fireSlot(bank, pad, vel, when, src) {
    var k = key(bank, pad), slot = M.slots[k];
    if (!slot || !G) return null;
    var smp = samples[slot.id];
    if (!smp || !smp.buf) { loadSample(slot.id).catch(function () { /* shown on the pad */ }); return null; }
    var o;
    if (slot.sync) {
      var pl = syncPlan(bank, pad);
      o = { buf: pl.buf, offset: pl.offset, dur: pl.dur, rate: pl.rate, fadeIn: pl.fadeIn, fadeOut: pl.fadeOut };
    } else {
      var reg = region(slot, smp);
      o = { buf: smp.buf, offset: reg.s0, dur: reg.dur, rate: Math.pow(2, (slot.pitch || 0) / 12),
        fadeIn: !smp.kit && reg.s0 > 0.0005, fadeOut: reg.s1 < smp.dur - 0.002 };
    }
    var group = smp.kit && smp.kit.choke ? smp.kit.choke : null;
    // ONE VOICE PER PAD (and per choke group: an open hat gives way to a closed one). The loop and note
    // repeat hand their hits to the sound device a little ahead, so "the hit before" can also be a hit
    // that is still to come:
    var now = G.ctx.currentTime, cutAt = null, forLoop = false;
    function replace(v) { if (v.bank === bank && v.pad === pad && v.note && v.note.src === 'pattern') forLoop = true; killVoice(v); }
    voices.slice().forEach(function (v) {
      if (v.kind !== 'hit' || v.done || v.killed) return;
      var same = v.bank === bank && v.pad === pad;
      if (!same && !(group && v.group === group)) return;
      if (v.t0 > when + 0.0005) {
        // it starts after this hit. The same pad a moment later is this very hit, played a little early:
        // it is dropped (no flam). Anything further away still plays, and takes over when its time comes.
        if (same && v.t0 - when < FLAM) replace(v);
        else if (cutAt == null || v.t0 < cutAt) cutAt = v.t0;
      } else if (v.t0 > now + 0.0005 && v.t0 > when - 0.0005) replace(v);     // the same instant, not sounding yet: replaced, not doubled
      else fadeVoice(v, when, 0.012);                                         // it sounds (or will by then): this hit takes over
    });
    o.when = when; o.gain = velGain(vel) * (slot.vol == null ? 1 : slot.vol);
    o.bank = bank; o.pad = pad; o.kind = 'hit'; o.group = group; o.bendable = true;
    var out = sendsAudio('drums') ? playBuffer(o) : null;
    if (out && cutAt != null) fadeVoice(out, cutAt, 0.012);
    if (out && forLoop) out.forLoop = true;   // it stands in for the loop's own hit: letting the pad go does not take it back
    fired = note({ type: 'sample', bank: bank, pad: pad, id: slot.id, vel: vel, when: Math.max(when, G.ctx.currentTime), offset: o.offset, dur: o.dur, rate: o.rate, sync: !!slot.sync, src: src || 'live' });
    if (out) out.note = fired;
    midiDrum(slot, pad, vel, when, fired);
    return out;
  }

  // ======================================================================
  // NOTES AND CHORDS IN THE APP KEY
  // ======================================================================

  function appKey() {
    var root = parseInt(App.store.get('fb.root', 9), 10), scale = App.store.get('fb.scale', 'minorPent');
    if (!(root >= 0 && root < 12)) root = 9;
    if (!Theory.SCALES[scale]) scale = 'minorPent';
    return { root: root, scale: scale };
  }
  function padIndex(pad) { return pad > 12 ? pad - 1 : NOTE_ORDER.indexOf(pad); }
  var STEP_NAME = ['1', '\u266d2', '2', '\u266d3', '3', '4', '\u266d5', '5', '\u266d6', '6', '\u266d7', '7']; // a note's place in the key
  // the notes a pad plays in a pitched mode: {midi: [..], label, sub}
  function padNotes(mode, reg, pad) {
    var k = appKey(), idx = padIndex(pad), base = 36 + 12 * reg + k.root;
    if (idx < 0) return null;
    if (mode === 'notes') {
      var steps = Theory.SCALES[k.scale].steps, n = steps.length;
      var m = base + 12 * Math.floor(idx / n) + steps[idx % n];
      if (m > 120) return null;
      return { midi: [m], label: Theory.midiName(m), sub: STEP_NAME[mod(steps[idx % n], 12)], root: m };
    }
    var sid = Theory.SCALES[k.scale].steps.length === 7 ? k.scale : Theory.parentScale(k.scale);
    var dia = Theory.diatonic(k.root, sid, false), S = Theory.SCALES[sid].steps;
    if (!dia.length) return null;
    var d = dia[idx % 7], rootM = base + 12 * Math.floor(idx / 7) + S[idx % 7];
    if (rootM > 108) return null;
    var iv = (Theory.QUALITIES[d.quality] || Theory.QUALITIES.maj).intervals;
    return { midi: iv.map(function (x) { return rootM + x; }), label: d.name, sub: d.roman, root: rootM };
  }
  function noteGain(vel) { return 0.12 + 0.6 * Math.pow(clamp(vel, 1, 127) / 127, 1.4); }
  function startNotes(midis, vel, when, ch, src, pad, mode, bank) {
    var s = getSynth(), on = [];
    midis.forEach(function (m) {
      if (App.scaleLock && !App.scaleLock.allows(m)) return; // Scale Lock: a note outside the scale stays silent
      on.push(m);
      if (s && sendsAudio('notes')) s.noteOn(m, noteGain(vel) / Math.sqrt(midis.length), when, ch || 0);
    });
    if (on.length && bendSemis() !== 0) synthBend(false);   // a note that starts while the stick is pushed starts there
    fired = on.length ? note({ type: 'notes', midi: on.slice(), vel: vel, when: Math.max(when, G.ctx.currentTime), pad: pad, bank: bank, mode: mode, src: src || 'live' }) : null;
    // the cable has one bend for all its notes: a note played by hand takes it over (the loop's notes do not)
    midiNotes(on, vel, true, when, fired, src !== 'pattern' && on.length ? on[0] : null);
    return on;
  }
  function stopNotes(midis, when, ch) {
    if (!midis || !midis.length) return;
    if (synth) midis.forEach(function (m) { try { synth.noteOff(m, when, ch || 0); } catch (e) { /* voice gone */ } });
    midiNotes(midis, 0, false, when);
  }

  // ======================================================================
  // MIDI OUT (optional): never a LUMI, always through App.midi's one funnel
  // ======================================================================

  var midiFn = null, midiFor = null, midiHeld = {};
  function midiPorts() {
    var list = [];
    try { list = (App.midi && App.midi.ready && App.midi.outputs) || []; } catch (e) { list = []; }
    return list.filter(function (p) { return p && !lumiName(p.name); });
  }
  function midiSender() {
    if (!M.midi.out || !App.midi || !App.midi.bindMusicalOutput) return null;
    var ports = midiPorts(), port = null, i;
    // Chrome on Windows renumbers ports: the saved NAME decides, the id only when the name still fits
    for (i = 0; i < ports.length; i++) if (String(ports[i].id) === String(M.midi.out) && (!M.midi.name || ports[i].name === M.midi.name)) port = ports[i];
    if (!port && M.midi.name) for (i = 0; i < ports.length; i++) if (ports[i].name === M.midi.name) port = ports[i];
    if (!port || lumiName(port.name)) { midiFn = null; midiFor = null; return null; }
    if (midiFor !== port.id) { midiFn = App.midi.bindMusicalOutput(port.id); midiFor = port.id; }
    return midiFn;
  }
  function setMidiOut(id) {
    var ports = midiPorts(), port = null;
    ports.forEach(function (p) { if (String(p.id) === String(id)) port = p; });
    midiAllOff();
    M.midi.out = port ? String(port.id) : '';
    M.midi.name = port ? port.name : '';
    midiFn = null; midiFor = null;
    save('midi');
    emit('bp:model', { what: 'midi' });
    return !!port;
  }
  function setMidiOpt(name, on) {
    if (['notes', 'drums', 'both'].indexOf(name) === -1) return;
    if (!on) midiAllOff();
    M.midi[name] = !!on;
    save('midi');
    emit('bp:model', { what: 'midi' });
  }
  // does the app itself sound this kind (drums | notes)? Not when it goes out on the cable only.
  function sendsAudio(kind) { return !(M.midi.out && M.midi[kind] && !M.midi.both && midiSender()); }
  function later(when, fn) {
    var ms = G ? (when - G.ctx.currentTime) * 1000 : 0;
    if (ms > 4) setTimeout(fn, ms); else fn();
  }
  // note-ons wait for their moment in a timer: a Stop in between takes them all back (midiGen) and a
  // hit that was taken back by itself says so on its log entry, so no note goes out after its note-off
  // and hangs on the synth
  var midiGen = 0;
  function midiNotes(midis, vel, on, when, entry, bendFor) {
    if (!M.midi.out || !M.midi.notes || !midis.length) return;
    var gen = midiGen;
    later(when, function () {
      if (on && (gen !== midiGen || (entry && entry.cancelled))) return;
      var send = midiSender();
      if (!send) return;
      // bendFor = this note's pitch: the cable's bend moves to it first, so the note starts in tune with the stick
      if (on && bendFor != null && bendSemis() !== 0) midiBend(true, bendFor);
      midis.forEach(function (m) {
        if (on) { if (send([0x90, m & 127, clamp(vel, 1, 127)])) midiHeld[m] = (midiHeld[m] || 0) + 1; }
        else if (midiHeld[m]) { send([0x80, m & 127, 0]); if (--midiHeld[m] <= 0) delete midiHeld[m]; }
      });
    });
  }
  function midiDrum(slot, pad, vel, when, entry) {
    if (!M.midi.out || !M.midi.drums) return;
    var kit = slot.id.indexOf('kit:') === 0 ? KIT_BY[slot.id.slice(4)] : null, n = kit ? kit.gm : 35 + pad;
    var gen = midiGen;
    later(when, function () {
      if (gen !== midiGen || (entry && entry.cancelled)) return;
      var send = midiSender();
      if (!send) return;
      // channel 10, a short note. Scale Lock is the app's rule for every note on the cable: it filters these too.
      if (send([0x99, n & 127, clamp(vel, 1, 127)])) setTimeout(function () { send([0x89, n & 127, 0]); }, 60);
    });
  }
  // THE BEND ON THE CABLE: one pitch bend for every note on channel 1, for a synth's usual +/-2 range.
  // Lock off: the stick as played. Scale Lock on (the app lets a bend out only when its sender placed
  // it on the scale: App.midi.onScale): it works on the note pad played last and still held, lands on
  // the scale note that bend reaches inside the synth's range and glides there (App.midi.scaleBend +
  // glide, as the MIDI Hub does for a LUMI's bend); with no note pad held it rests in the middle.
  var bendOut = 0, bendAim = 0, bendNow = 0, BEND_ROOM = { up: 2, down: -2 };
  function bendBase() {
    var best = null;
    for (var p in held) { var h = held[p]; if (h.notes && h.notes.length && (!best || h.t >= best.t)) best = h; }
    return best ? best.notes[0] : null;
  }
  function bendSend(semis, placed) {
    var send = midiSender();
    if (!send) return;
    var v = clamp(Math.round(8192 + (semis / 2) * 8191), 0, 16383);
    if (Math.abs(semis) > 2) v = semis > 0 ? 16383 : 0;
    if (v === bendOut) return;
    var bytes = [0xe0, v & 127, (v >> 7) & 127];
    var sent = placed && App.midi.onScale ? App.midi.onScale(function () { return send(bytes); }) : send(bytes);
    if (sent) bendOut = v;
  }
  // atOnce: a note that starts now (base = its pitch) starts in tune with the stick; else a stick move
  function midiBend(atOnce, base) {
    if (!M.midi.out || !M.midi.notes) return;
    var semis = bendSemis(), m = App.midi;
    if (!bendLocked()) {
      if (m && m.glide) m.glide('bp:bend', 0, null);
      bendAim = 0; bendNow = semis;
      bendSend(semis, false);
      return;
    }
    var to = bendAim = m.scaleBend(base != null ? base : bendBase(), semis, BEND_ROOM, bendAim);
    if (atOnce || !m.glide) {
      if (m.glide) m.glide('bp:bend', 0, null);
      bendNow = to;
      bendSend(to, true);
    } else m.glide('bp:bend', bendNow, to, function (v) { bendNow = v; bendSend(v, true); });
  }
  function midiAllOff() {
    var send = midiFn;
    midiGen++;
    if (App.midi && App.midi.glide) App.midi.glide('bp:bend', 0, null);
    if (send) {
      Object.keys(midiHeld).forEach(function (m) { send([0x80, +m & 127, 0]); });
      if (bendOut && bendOut !== 8192) send([0xe0, 0, 64]);
    }
    midiHeld = {}; bendOut = 0; bendAim = 0; bendNow = 0;
  }

  // ======================================================================
  // TRANSPORT: the Beat Pad's own beat clock on the audio clock
  // ======================================================================

  var T = { running: false, recording: false, bpm: 120, bpb: 4, aT: 0, aB: 0, sched: 0, metMine: false, ownTick: false, takeSnap: null, takeN: 0, counted: -99 };
  var timer = null, metBusy = false;
  var clips = {};        // "bank:pad" -> {bank, pad, startB, lenB, next, stopB, voices, vel}
  var held = {};         // pad -> the press that is down
  var pendingOffs = [];  // note-offs of pattern notes not sent yet: {midi, at, ch}
  var undoStack = [];

  function readClock() {
    var b = parseInt(App.store.get('met.bpm', 120), 10);
    T.bpm = clamp(b >= 30 && b <= 280 ? b : 120, 30, 280);
    var n = parseInt(String(App.store.get('met.sig', '4/4')).split('/')[0], 10);
    T.bpb = n >= 1 && n <= 16 ? n : 4;
  }
  function beatAt(t) { return T.aB + (t - T.aT) * T.bpm / 60; }
  function timeAt(b) { return T.aT + (b - T.aB) * 60 / T.bpm; }
  function patLen() { return M.pat.bars * T.bpb; }
  function met() { return App.metronome || null; }
  function ensureTimer() { if (!timer) timer = setInterval(tick, TICK_MS); }
  function idleTimer() {
    if (!timer || T.running) return;
    for (var p in held) if (held[p].rep) return;
    if (pendingOffs.length) return;
    clearInterval(timer); timer = null;
  }

  function start(opts) {
    opts = opts || {};
    var c = audio();
    if (!c) return false;
    if (T.running) return true;
    if (locked(c)) { emit('bp:state', { what: 'locked' }); return false; }
    readClock();
    var now = c.currentTime, m = met(), metWas = !!(m && m.running()), t0 = now + 0.06;
    if (metWas) {
      // the click is already going: the first beat joins its next beat that is not scheduled yet
      var nb = m.nearestBeat(now + 0.3), len = 60 / T.bpm;
      if (nb != null) { while (nb < now + 0.24) nb += len; t0 = nb; }
    }
    metBusy = true;
    emit('transport:claim', { owner: 'beatpad' }); // one beat authority: Jam, a lesson, the click all stop
    metBusy = false;
    T.aT = t0; T.aB = opts.countIn ? -T.bpb : 0; T.sched = T.aB; T.counted = -99;
    T.running = true; T.metMine = false; T.ownTick = false; T.recording = false;
    if (opts.record) { T.recording = true; beginTake(); }
    if (m && (metWas || opts.countIn || (opts.record && M.set.click))) {
      metBusy = true;
      var ok = false;
      try { ok = m.start(t0); } catch (e) { ok = false; }
      metBusy = false;
      T.metMine = ok && !metWas;
      T.ownTick = !ok && !!opts.countIn;
    } else if (opts.countIn) T.ownTick = true;
    if (G.delay) G.delay.delayTime.setTargetAtTime(delayTime(), now, 0.05);
    try { App.wake.acquire('beatpad'); } catch (e2) { /* no wake lock here */ }
    ensureTimer();
    tick();
    emit('bp:state', { what: 'start' });
    return true;
  }
  function stop(why) {
    if (!T.running) { releaseAll(); return false; }
    T.running = false;
    var now = G.ctx.currentTime;
    for (var hp in held) takeBack(held[hp], now);   // a repeat that has not sounded yet is not kept in the take
    endTake();
    T.recording = false;
    stopClips(0.03);
    // Stop means now: what was only handed to the sound device for the next moments (the loop's next
    // hits, a repeat) never sounds; a hit that already sounds rings out
    voices.slice().forEach(function (v) { if (!v.done && v.t0 > now + 0.0005) killVoice(v); });
    if (synth && synth.cancelScheduled) synth.cancelScheduled(now);
    log.forEach(function (x) { if (x.when > now + 0.0005) x.cancelled = true; });
    midiGen++;
    pendingOffs.forEach(function (o) { stopNotes([o.midi], now, o.ch); });
    pendingOffs = [];
    releaseAll();
    if (T.metMine && met()) { metBusy = true; met().stop(); metBusy = false; }
    T.metMine = false; T.ownTick = false;
    try { App.wake.release('beatpad'); } catch (e) { /* none held */ }
    idleTimer();
    flushSaves();
    emit('bp:state', { what: 'stop', why: why || '' });
    return true;
  }
  function toggle() { return T.running ? (stop('button'), false) : start({}); }
  // everything silent, now (the View button)
  function panic() {
    stop('panic');
    if (G) {
      var now = G.ctx.currentTime;
      voices.slice().forEach(function (v) { fadeVoice(v, now, 0.03); });
      if (synth) synth.allNotesOff();
    }
    midiAllOff();
    try { if (App.midi && App.midi.flushMusicalOutputs && M.midi.out) App.midi.flushMusicalOutputs('Beat Pad stopped.'); } catch (e) { /* no MIDI */ }
    emit('bp:state', { what: 'panic' });
  }

  // ---- record ---------------------------------------------------------------

  function beginTake() { T.takeSnap = clone(M.pat.events); T.takeN = 0; }
  function endTake() {
    if (!T.takeSnap) return;
    var snap = T.takeSnap, n = T.takeN;
    T.takeSnap = null; T.takeN = 0;
    if (!n) return;
    pushUndo('take', function () { M.pat.events = snap; save('pat'); });
    save('pat');
  }
  // the Record button: stopped = one bar of count-in, then record; playing = record on / off
  function record() {
    var c = audio();
    if (!c) return false;
    if (!T.running) return start({ countIn: true, record: true });
    var m = met();
    if (T.recording) {
      endTake();
      T.recording = false;
      if (T.metMine && m) { metBusy = true; m.stop(); metBusy = false; T.metMine = false; }
    } else {
      T.recording = true;
      beginTake();
      if (M.set.click && m && !m.running()) {
        var at = timeAt(Math.ceil(beatAt(c.currentTime + 0.1)));
        metBusy = true;
        var ok = false;
        try { ok = m.start(at); if (ok && m.sync) m.sync(at, mod(Math.round(beatAt(at)), T.bpb)); } catch (e) { ok = false; }
        metBusy = false;
        T.metMine = ok;
      }
    }
    emit('bp:state', { what: 'record' });
    return true;
  }
  // a live hit goes into the pattern on the nearest grid line
  function recordHit(p, now) {
    if (!T.running || !T.recording) return;
    var grid = GRID[M.set.quant] || 0.25, b = beatAt(now), q = Math.round(b / grid) * grid, L = patLen();
    if (q < 0) { if (b < -grid / 2) return; q = 0; } // during the count-in only a hit just before the one counts
    var e = { b: mod(q, L), pad: p.pad, bank: p.bank, mode: p.mode, vel: p.vel, len: grid };
    if (Math.abs(e.b - L) < 1e-6) e.b = 0;
    // the same pad on the same line again: the new hit replaces the old one
    M.pat.events = M.pat.events.filter(function (x) { return !(x.pad === e.pad && x.bank === e.bank && x.mode === e.mode && Math.abs(x.b - e.b) < 1e-6); });
    if (q >= T.sched - 1e-9) e.skip = q; // it was just played by hand: the scheduler leaves this one pass out
    M.pat.events.push(e);
    T.takeN++;
    p.rec = e; p.recAt = q;
    save('pat');
  }
  function clearPattern() {
    if (!M.pat.events.length) return false;
    var snap = clone(M.pat.events);
    M.pat.events = [];
    if (T.takeSnap) { T.takeSnap = []; T.takeN = 0; }
    pushUndo('clear', function () { M.pat.events = snap; save('pat'); });
    save('pat');
    emit('bp:model', { what: 'pat' });
    return true;
  }
  // THE LOOP EDITOR on the page (the roll): ONE gesture = one change = one undo step. fn gets the
  // event list to change in place (add, remove, move, lengthen) and returns false for "nothing changed".
  // Every event is cleaned after it: on the loop, on a grid line of at least 1/32, at least that long.
  function editPattern(label, fn) {
    loadModel();
    var snap = clone(M.pat.events), L = patLen();
    var r = false;
    try { r = fn(M.pat.events, L); } catch (e) { console.error('beatpad edit', e); M.pat.events = snap; return false; }
    if (r === false) { M.pat.events = snap; return false; }
    M.pat.events = M.pat.events.filter(function (e) { return e && e.pad >= 1 && e.pad <= 18 && isFinite(e.b) && e.b >= 0 && e.b < L - 1e-9; });
    M.pat.events.forEach(function (e) {
      delete e.skip;
      e.vel = clamp(Math.round(+e.vel || 100), 1, 127);
      e.len = Math.max(0.125, Math.min(L, +e.len || 0.25));
    });
    pushUndo(label || 'edit', function () { M.pat.events = snap; save('pat'); });
    save('pat');
    emit('bp:model', { what: 'pat' });
    return true;
  }
  function setPatBars(n) {
    if ([1, 2, 4].indexOf(n) === -1 || n === M.pat.bars) return false;
    var was = M.pat.bars;
    M.pat.bars = n;
    pushUndo('length', function () { M.pat.bars = was; save('pat'); });
    save('pat');
    emit('bp:model', { what: 'pat' });
    return true;
  }

  // ---- the scheduler ----------------------------------------------------------

  function tick() {
    var c = G && G.ctx;
    if (!c) return;
    var now = c.currentTime;
    if (T.running) {
      var hT = now + LOOK, hB = beatAt(hT);
      if (timeAt(T.sched) < now - 0.002) T.sched = beatAt(now); // fell behind (a stalled tab): jump, never play late
      countBeats(T.sched, hB);
      if (hB > 0) schedPattern(Math.max(0, T.sched), hB);
      schedClips(now, hT);
      T.sched = hB;
    }
    schedRepeats(now);
    if (pendingOffs.length) {
      pendingOffs = pendingOffs.filter(function (o) {
        if (o.at > now + LOOK) return true;
        stopNotes([o.midi], Math.max(now, o.at), o.ch);
        return false;
      });
    }
    idleTimer();
  }
  function countBeats(b0, b1) {
    for (var b = Math.ceil(b0 - 1e-9); b < b1; b++) {
      if (b >= 0) {
        if (T.counted < 0 && T.metMine && !M.set.click && met()) {
          // the click was only the count-in: it stops on the one
          var m = met(); setTimeout(function () { if (T.metMine && !M.set.click) { metBusy = true; m.stop(); metBusy = false; T.metMine = false; } }, Math.max(0, (timeAt(0) - G.ctx.currentTime) * 1000 + 30));
        }
        T.counted = b;
        break;
      }
      if (b <= T.counted) continue;
      T.counted = b;
      var when = timeAt(b);
      if (T.ownTick) ownTick(when, b === -T.bpb);
      emit('bp:count', { n: b + T.bpb + 1, of: T.bpb, when: when });
    }
  }
  function ownTick(when, accent) {
    var c = G.ctx, o = c.createOscillator(), g = c.createGain();
    o.frequency.value = accent ? 1568 : 1046;
    g.gain.setValueAtTime(0.0001, when); g.gain.linearRampToValueAtTime(0.28, when + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, when + 0.06);
    o.connect(g); g.connect(c.destination); o.start(when); o.stop(when + 0.08);
  }
  function schedPattern(b0, b1) {
    var L = patLen(), ev = M.pat.events, i, due = [];
    if (!ev.length || !(L > 0)) return;
    for (i = 0; i < ev.length; i++) {
      var e = ev[i];
      if (e.b >= L) continue; // a longer pattern made shorter keeps its far notes, unheard
      var k = Math.ceil((b0 - e.b) / L - 1e-9), abs = k * L + e.b;
      while (abs < b1 - 1e-9) {
        if (abs >= b0 - 1e-9) {
          if (e.skip != null && Math.abs(e.skip - abs) < 1e-6) delete e.skip;
          else due.push({ at: abs, e: e });
        }
        abs += L;
      }
    }
    // in the order they sound (takes are stored in the order they were played): a pad's later hit
    // takes over from its earlier one, never the other way round
    due.sort(function (x, y) { return x.at - y.at; });
    for (i = 0; i < due.length; i++) trigger(due[i].e, timeAt(due[i].at));
  }
  function trigger(e, when) {
    fired = null;
    if (e.mode === 'drums' || e.mode === 'clips') {
      var slot = M.slots[key(e.bank, e.pad)];
      if (!slot || slot.sync) return; // loops are launched, not recorded
      fireSlot(e.bank, e.pad, e.vel, when, 'pattern');
    } else {
      var pn = padNotes(e.mode, e.bank, e.pad);
      if (!pn) return;
      // a note that sounds again first ends the one before it (its own end would cut the new one short)
      pendingOffs = pendingOffs.filter(function (o) {
        if (pn.midi.indexOf(o.midi) === -1) return true;
        stopNotes([o.midi], Math.max(G.ctx.currentTime, when - 0.003), o.ch);
        return false;
      });
      var on = startNotes(pn.midi, e.vel, when, PAT_CH, 'pattern', e.pad, e.mode, e.bank);
      var off = when + Math.max(0.05, e.len * 60 / T.bpm - 0.01);
      on.forEach(function (m) { pendingOffs.push({ midi: m, at: off, ch: PAT_CH }); });
    }
    emit('bp:hit', { pad: e.pad, bank: e.bank, mode: e.mode, vel: e.vel, when: when, src: 'pattern', note: fired });
  }

  // ---- loops (clips): start on the bar, go round, stop at the end of the bar ----

  function nextLine(b, unit) { return Math.ceil(b / unit - 1e-6) * unit; }
  function toggleClip(bank, pad, vel) {
    var k = key(bank, pad), cl = clips[k], slot = M.slots[k], c = G.ctx;
    if (!slot) return null;
    if (cl) {
      if (cl.stopB == null) {
        var nowB = beatAt(c.currentTime);
        if (nowB < cl.startB) { delete clips[k]; return { state: 'off' }; }      // it had not started yet: just take it back
        cl.stopB = nextLine(nowB + 0.02, T.bpb);                                   // the end of this bar
        return { state: 'stopping' };
      }
      cl.stopB = null;                                                             // changed my mind: it stays
      return { state: 'on' };
    }
    var startB;
    if (!T.running) { if (!start({})) return null; startB = 0; }
    else {
      var unit = M.set.launch === 'beat' ? 1 : T.bpb, b = beatAt(c.currentTime + 0.03);
      startB = Math.max(0, nextLine(b, unit));
    }
    if (slot.sync) syncRender(bank, pad);
    clips[k] = { bank: bank, pad: pad, startB: startB, lenB: slot.bars * T.bpb, next: 0, stopB: null, voices: [], vel: vel };
    return { state: 'queued' };
  }
  function schedClips(now, hT) {
    Object.keys(clips).forEach(function (k) {
      var cl = clips[k], slot = M.slots[k], smp = slot && samples[slot.id];
      if (!slot || !smp || !smp.buf) { endClip(k, now, 0.02); return; }
      cl.lenB = slot.bars * T.bpb;
      for (;;) {
        var b0 = cl.startB + cl.next * cl.lenB;
        if (cl.stopB != null && b0 >= cl.stopB - 1e-6) break;
        var t0 = timeAt(b0);
        if (t0 >= hT) break;
        cl.next++;
        if (t0 < now - 0.03) continue; // missed while the tab slept
        startIter(cl, slot, smp, b0, t0);
      }
      // close what ends inside the look-ahead: the bar a stop was asked for, or the end of the round
      cl.voices = cl.voices.filter(function (v) { return !v.v.done; });
      cl.voices.forEach(function (it) {
        if (it.closed) return;
        if (cl.stopB != null && it.b0 >= cl.stopB - 1e-6) {
          // the stop came in the last moment of a round: the next round was already scheduled
          it.closed = true;
          if (it.note) it.note.cancelled = true;
          killVoice(it.v);
          return;
        }
        var endB = cl.stopB != null ? Math.min(it.endB, cl.stopB) : it.endB, tEnd = timeAt(endB);
        if (tEnd >= hT) return;
        it.closed = true;
        var cut = endB < it.endB - 1e-6 || it.short;
        if (cut || it.fadeOut) {
          try {
            it.v.gn.gain.setValueAtTime(it.v.gain, Math.max(now, tEnd - 0.005));
            it.v.gn.gain.linearRampToValueAtTime(0, Math.max(now + 0.001, tEnd));
            it.v.src.stop(tEnd + 0.01);
          } catch (e) { /* ended */ }
        }
      });
      if (cl.stopB != null && timeAt(cl.stopB) < now && !cl.voices.length) delete clips[k];
    });
  }
  function startIter(cl, slot, smp, b0, t0) {
    var o, it = { b0: b0, endB: b0 + cl.lenB, closed: false };
    if (slot.sync) {
      var pl = syncPlan(cl.bank, cl.pad);
      o = { buf: pl.buf, offset: pl.offset, dur: pl.dur, rate: pl.rate, fadeIn: pl.fadeIn };
      it.fadeOut = pl.fadeOut; it.bpm = pl.bpm; it.base = pl.base; it.sync = true;
    } else {
      var reg = region(slot, smp), rate = Math.pow(2, (slot.pitch || 0) / 12);
      o = { buf: smp.buf, offset: reg.s0, dur: reg.dur, rate: rate, fadeIn: !smp.kit && reg.s0 > 0.0005 };
      it.fadeOut = reg.s1 < smp.dur - 0.002;
      it.short = reg.dur / rate > cl.lenB * 60 / T.bpm + 0.001; // longer than its round: cut at the bar
      if (!it.short) { it.closed = true; o.fadeOut = it.fadeOut; }
    }
    o.when = t0; o.gain = velGain(cl.vel || 100) * (slot.vol == null ? 1 : slot.vol);
    o.bank = cl.bank; o.pad = cl.pad; o.kind = 'clip';
    if (sendsAudio('drums')) { it.v = playBuffer(o); cl.voices.push(it); }
    it.note = note({ type: 'clip', bank: cl.bank, pad: cl.pad, id: slot.id, when: t0, beat: b0, offset: o.offset, dur: o.dur, rate: o.rate, sync: !!slot.sync, src: 'clip' });
    if (it.v) it.v.note = it.note;
    emit('bp:hit', { pad: cl.pad, bank: cl.bank, mode: 'clips', vel: cl.vel || 100, when: t0, src: 'clip', note: it.note });
  }
  function endClip(k, at, secs) {
    var cl = clips[k];
    if (!cl) return;
    cl.voices.forEach(function (it) { fadeVoice(it.v, at, secs); });
    delete clips[k];
  }
  function stopClips(secs) {
    var now = G ? G.ctx.currentTime : 0;
    Object.keys(clips).forEach(function (k) { endClip(k, now, secs); });
  }
  function clipState(bank, pad) {
    var cl = clips[key(bank, pad)];
    if (!cl || !G) return null;
    var b = beatAt(G.ctx.currentTime);
    return { state: b < cl.startB ? 'queued' : cl.stopB != null ? 'stopping' : 'playing', pos: b < cl.startB ? 0 : mod(b - cl.startB, cl.lenB) / cl.lenB };
  }

  // ---- note repeat ----------------------------------------------------------------

  function repGrid(h) {
    var g = GRID[M.set.rep] || 0.25;
    if (h.pad === 9 && h.amt != null) g = g / (h.amt > 0.8 ? 4 : h.amt > 0.45 ? 2 : 1); // RT: a deeper pull plays faster
    return Math.max(1 / 16, g);
  }
  function repVel(h) {
    if (h.pad === 1 && h.amt != null) return clamp(Math.round(28 + h.amt * 99), 1, 127);  // LT: a deeper pull plays louder
    return h.vel;
  }
  function schedRepeats(now) {
    for (var p in held) {
      var h = held[p];
      if (!h.rep) continue;
      var g = repGrid(h), beat = 60 / T.bpm, guard = 0;
      if (T.running) {
        if (h.g !== g || h.nextB == null) { h.g = g; h.nextB = nextLine(beatAt(now) + g * 0.4, g); }
        while (timeAt(h.nextB) < now + REP_LOOK && guard++ < 16) {
          var when = timeAt(h.nextB);
          if (when >= now - 0.005) repHit(h, when, h.nextB, g);
          h.nextB += g;
        }
      } else {
        if (h.nextT == null) h.nextT = h.t + g * beat;
        while (h.nextT < now + REP_LOOK && guard++ < 16) {
          if (h.nextT >= now - 0.005) repHit(h, h.nextT, null, g);
          h.nextT += g * beat;
        }
      }
    }
  }
  function repHit(h, when, absB, g) {
    var vel = repVel(h), a = { when: when, v: null, note: null, ev: null, old: null, midis: null, ch: h.ch || 0 };
    fired = null;
    if (h.kind === 'hit') a.v = fireSlot(h.bank, h.pad, vel, when, 'repeat');
    else if (h.kind === 'notes' && h.midi) {
      stopNotes(h.notes, when, h.ch);
      h.notes = startNotes(h.midi, vel, when + 0.001, h.ch, 'repeat', h.pad, h.mode, h.bank);
      a.midis = h.notes;
    }
    a.note = fired;
    if (absB != null && T.recording && absB >= -1e-6) {
      var L = patLen(), e = { b: mod(absB, L), pad: h.pad, bank: h.bank, mode: h.mode, vel: vel, len: g * 0.8, skip: absB };
      var same = function (x) { return x.pad === e.pad && x.bank === e.bank && x.mode === e.mode && Math.abs(x.b - e.b) < 1e-6; };
      a.old = M.pat.events.filter(same);
      M.pat.events = M.pat.events.filter(function (x) { return !same(x); });
      M.pat.events.push(e);
      a.ev = e;
      T.takeN++;
      save('pat');
    }
    // at a fast rate more than one repeat is on its way at a time
    var nowT = G.ctx.currentTime;
    h.ahead = (h.ahead || []).filter(function (x) { return x.when > nowT; });
    h.ahead.push(a);
    emit('bp:hit', { pad: h.pad, bank: h.bank, mode: h.mode, vel: vel, when: when, src: 'repeat', note: fired });
  }
  // The pad was let go (or the beat stopped) before its next repeat sounded: that repeat was already
  // handed on, and is taken back. It does not sound, is not sent, and is not kept in the loop.
  function takeBack(h, now) {
    var list = h && h.ahead;
    if (!list) return;
    h.ahead = null;
    list.forEach(function (a) {
      if (!(a.when > now + 0.0005)) return;     // it sounds already: it was played
      if (!(a.v && a.v.forLoop)) {              // (a repeat that stood in for the loop's own hit plays: it is the loop's)
        if (a.note) a.note.cancelled = true;
        if (a.v) killVoice(a.v);
        if (a.midis && synth && synth.cancelScheduled) a.midis.forEach(function (m) { synth.cancelScheduled(now, m, a.ch); });
      }
      if (!a.ev) return;
      var i = M.pat.events.indexOf(a.ev);
      if (i === -1) return;
      M.pat.events.splice(i, 1);
      (a.old || []).forEach(function (x) { M.pat.events.push(x); });     // what it had replaced is back
      T.takeN = Math.max(0, T.takeN - 1);
      save('pat');
    });
  }
  function setRepeat(on) {
    M.set.repOn = !!on;
    save('set');
    for (var p in held) held[p].rep = M.set.repOn && (held[p].kind === 'hit' || held[p].kind === 'notes');
    if (M.set.repOn) ensureTimer();
    emit('bp:state', { what: 'repeat' });
  }

  // ======================================================================
  // PADS: press, pressure, release
  // ======================================================================

  // what a press of this pad does in this mode: hit | clip | notes | empty
  function kindOf(mode, bank, pad) {
    if (mode === 'notes' || mode === 'chords') return padNotes(mode, bank, pad) ? 'notes' : 'empty';
    var slot = M.slots[key(bank, pad)];
    if (!slot) return 'empty';
    return mode === 'clips' || slot.sync ? 'clip' : 'hit';
  }
  // A context the browser has not unlocked yet keeps its clock at 0 (a controller
  // button or a MIDI key is no "user gesture": only a click, a tap or a computer
  // key is). Hits scheduled then would all sound at once at the first click. So:
  // the first hit may be that very click and plays; what piles up behind it is
  // not sounded, and what was scheduled is taken back when the lock stays.
  var lockedAt = 0, lockT = null;
  function locked(c) {
    if (c.state === 'running') { lockedAt = 0; return false; }
    var now = performance.now();
    if (!lockedAt) {
      lockedAt = now;
      clearTimeout(lockT);
      lockT = setTimeout(sweepLocked, 1200); // a sound device may need a moment to wake up
      return false;
    }
    return now - lockedAt > 1000;
  }
  function sweepLocked() {
    var c = G && G.ctx;
    if (!c || c.state === 'running') { lockedAt = 0; return; }
    if (T.running) stop('locked');
    voices.slice().forEach(function (v) {
      v.done = true;
      try { v.src.onended = null; v.src.stop(); } catch (e) { /* never started */ }
      try { v.gn.disconnect(); } catch (e2) { /* gone */ }
    });
    voices.length = 0;
    if (synth) { try { synth.allNotesOff(); } catch (e3) { /* no voices */ } }
    emit('bp:state', { what: 'locked' });
  }
  function press(pad, vel, src) {
    pad = pad | 0;
    if (!(pad >= 1 && pad <= 18)) return null;
    var c = audio();
    if (!c) return null;
    if (locked(c)) { emit('bp:state', { what: 'locked' }); return null; }
    vel = clamp(Math.round(vel || 100), 1, 127);
    if (held[pad]) release(pad);
    var now = c.currentTime, mode = M.mode, bank = curBank();
    // ch = this pad's own voice channel in the app's synth (the loop's notes have theirs, PAT_CH): a note
    // that is let go or taken back is THIS pad's, never the same pitch from another pad or from the loop,
    // and a trigger's pull shapes only its own notes
    var p = { pad: pad, vel: vel, src: src || 'touch', mode: mode, bank: bank, t: now, kind: kindOf(mode, bank, pad), ch: pad };
    if (p.kind === 'clip') {
      p.clip = toggleClip(bank, pad, vel);
    } else if (p.kind === 'hit') {
      p.voice = fireSlot(bank, pad, vel, now, 'live');
      recordHit(p, now);
    } else if (p.kind === 'notes') {
      var pn = padNotes(mode, bank, pad);
      p.midi = pn.midi;
      p.notes = startNotes(pn.midi, vel, now, p.ch, 'live', pad, mode, bank);
      recordHit(p, now);
    }
    p.rep = M.set.repOn && (p.kind === 'hit' || p.kind === 'notes');
    held[pad] = p;
    if (p.rep || T.running) ensureTimer();
    emit('bp:hit', { pad: pad, bank: bank, mode: mode, vel: vel, when: now, src: 'live', kind: p.kind });
    return p;
  }
  // a trigger's pull while it is held (0..1)
  function pressure(pad, amt) {
    var h = held[pad];
    if (!h) return;
    h.amt = clamp(+amt || 0, 0, 1);
    if (h.kind === 'notes' && synth) synth.pressure(0.35 + 0.65 * h.amt, h.ch);
  }
  function release(pad) {
    var h = held[pad];
    if (!h) return;
    delete held[pad];
    var now = G ? G.ctx.currentTime : 0;
    takeBack(h, now);
    if (h.notes) stopNotes(h.notes, now, h.ch);
    if (h.rec && h.kind === 'notes' && T.running) {
      // a held note is as long as it was held, on the grid
      var grid = GRID[M.set.quant] || 0.25, len = Math.round((beatAt(now) - h.recAt) / grid) * grid;
      h.rec.len = clamp(len, grid, patLen());
      save('pat');
    }
    idleTimer();
    emit('bp:up', { pad: pad });
  }
  function releaseAll() { Object.keys(held).forEach(function (p) { release(+p); }); }
  // a press that turned out to be a swipe: take back what it started
  function cancelPress(pad) {
    var h = held[pad];
    if (!h) return;
    if (h.voice) fadeVoice(h.voice, G.ctx.currentTime, 0.03);
    if (h.rec) { var i = M.pat.events.indexOf(h.rec); if (i !== -1) { M.pat.events.splice(i, 1); T.takeN = Math.max(0, T.takeN - 1); save('pat'); } h.rec = null; }
    if (h.clip) {
      var k = key(h.bank, h.pad), cl = clips[k];
      if (h.clip.state === 'queued' && cl) endClip(k, G.ctx.currentTime, 0.02);
      else if (h.clip.state === 'stopping' && cl) cl.stopB = null;
    }
    release(pad);
  }

  // ======================================================================
  // EDITING: what a pad holds
  // ======================================================================

  function pushUndo(label, fn) {
    undoStack.push({ label: label, fn: fn });
    if (undoStack.length > 30) undoStack.shift();
    emit('bp:state', { what: 'undo' });
  }
  function undo() {
    var u = undoStack.pop();
    if (!u) return null;
    try { u.fn(); } catch (e) { console.error('beatpad undo', e); }
    emit('bp:model', { what: 'undo' });
    emit('bp:undo', { label: u.label });
    emit('bp:state', { what: 'undo' });
    return u.label;
  }
  function restoreSlot(k, was) {
    return function () {
      var p = k.split(':');
      if (was) M.slots[k] = was; else delete M.slots[k];
      dropRender(+p[0], +p[1]);
      if (clips[k] && !was) endClip(k, G ? G.ctx.currentTime : 0, 0.02);
      if (was) loadSample(was.id).then(function () { renderSoon(0); }, function () { /* the pad says it is missing */ });
      save('slots');
    };
  }
  // the first setting of a sound on a pad: beat start on its first hit, and
  // a sound as long as 1 / 2 / 4 / 8 bars is a loop that follows the clock
  function autoSlot(smp) {
    readClock();
    var g = DSP.guessBars(smp.dur - smp.onset, T.bpm, T.bpb);
    return { id: smp.id, name: smp.name, vol: 1, pitch: 0, start: smp.onset, end: null, sync: !!g && smp.dur - smp.onset >= 1.6, bars: g ? g.bars : 1, auto: true };
  }
  function setSlot(bank, pad, slot, label) {
    var k = key(bank, pad), was = M.slots[k] ? clone(M.slots[k]) : null;
    if (slot) M.slots[k] = slot; else delete M.slots[k];
    dropRender(bank, pad);
    if (clips[k]) endClip(k, G ? G.ctx.currentTime : 0, 0.02);
    pushUndo(label, restoreSlot(k, was));
    save('slots');
    if (slot && slot.sync) renderSoon(0);
    trimMemory();
    emit('bp:model', { what: 'slot', bank: bank, pad: pad });
  }
  function assignFile(bank, pad, file) {
    return addFile(file).then(function (smp) {
      setSlot(bank, pad, autoSlot(smp), 'load');
      return M.slots[key(bank, pad)];
    });
  }
  function removeSlot(bank, pad) {
    if (!M.slots[key(bank, pad)]) return false;
    setSlot(bank, pad, null, 'remove');
    return true;
  }
  function swapSlots(bank, a, b) {
    if (a === b) return false;
    var ka = key(bank, a), kb = key(bank, b), sa = M.slots[ka] || null, sb = M.slots[kb] || null;
    if (!sa && !sb) return false;
    function put(k, s) { if (s) M.slots[k] = s; else delete M.slots[k]; }
    put(ka, sb); put(kb, sa);
    var ra = renders[ka], rb = renders[kb];
    if (rb) renders[ka] = rb; else delete renders[ka];
    if (ra) renders[kb] = ra; else delete renders[kb];
    [ka, kb].forEach(function (k) { if (clips[k]) endClip(k, G ? G.ctx.currentTime : 0, 0.02); });
    pushUndo('swap', function () { put(ka, sa); put(kb, sb); dropRender(bank, a); dropRender(bank, b); renderSoon(0); save('slots'); });
    save('slots');
    emit('bp:model', { what: 'swap', bank: bank, a: a, b: b });
    return true;
  }
  // change a pad's settings. `gesture` = one id for a whole drag: ONE undo step.
  var lastEdit = { k: null, g: null };
  function editSlot(bank, pad, patch, gesture) {
    var k = key(bank, pad), slot = M.slots[k], smp = slot && samples[slot.id];
    if (!slot) return null;
    if (!gesture || lastEdit.k !== k || lastEdit.g !== gesture) {
      pushUndo(patch && patch.label ? patch.label : 'edit', restoreSlot(k, clone(slot)));
      lastEdit = { k: k, g: gesture || null };
    }
    var dur = smp && smp.buf ? smp.dur : null, shape = false;
    if (patch.start != null) {
      var end = slot.end == null ? (dur == null ? Infinity : dur) : slot.end;
      slot.start = clamp(+patch.start || 0, 0, Math.max(0, end - 0.02));
      slot.auto = false; shape = true;
    }
    if (patch.end !== undefined) {
      if (patch.end == null || (dur != null && patch.end >= dur - 0.0005)) slot.end = null;
      else slot.end = Math.max(slot.start + 0.02, dur == null ? +patch.end : Math.min(dur, +patch.end));
      shape = true;
    }
    if (patch.auto === true && smp && smp.buf) { slot.start = Math.min(smp.onset, (slot.end == null ? smp.dur : slot.end) - 0.02); slot.auto = true; shape = true; }
    if (patch.sync != null) { slot.sync = !!patch.sync; shape = true; }
    if (patch.bars != null && [1, 2, 4, 8].indexOf(+patch.bars) !== -1) { slot.bars = +patch.bars; shape = true; }
    if (patch.pitch != null) { slot.pitch = clamp(Math.round(+patch.pitch), -12, 12); shape = true; }
    if (patch.vol != null) slot.vol = clamp(+patch.vol, 0, 1.5);
    if (patch.name != null) slot.name = String(patch.name).slice(0, 40);
    if (shape) {
      if (clips[k] && !slot.sync && M.mode !== 'clips') endClip(k, G ? G.ctx.currentTime : 0, 0.02);
      if (slot.sync) renderSoon(gesture ? 180 : 0);
    }
    save('slots');
    emit('bp:model', { what: 'edit', bank: bank, pad: pad });
    return slot;
  }
  function resetKit() {
    var was = {}, k;
    for (k in M.slots) if (k.charAt(0) === '0') was[k] = clone(M.slots[k]);
    var fresh = kitSlots();
    for (k in M.slots) if (k.charAt(0) === '0') delete M.slots[k];
    for (k in fresh) M.slots[k] = fresh[k];
    pushUndo('kit', function () {
      var q;
      for (q in M.slots) if (q.charAt(0) === '0') delete M.slots[q];
      for (q in was) M.slots[q] = was[q];
      Object.keys(was).forEach(function (id) { loadSample(was[id].id).catch(function () { /* missing */ }); });
      save('slots');
    });
    for (k in renders) if (k.charAt(0) === '0') delete renders[k];
    save('slots');
    trimMemory();
    emit('bp:model', { what: 'kit' });
  }

  // ======================================================================
  // WHAT THE PAGE DRAWS
  // ======================================================================

  function secs(s) { return (s < 10 ? s.toFixed(s < 1 ? 2 : 1) : Math.round(s)) + ' s'; }
  function hashDeg(id) { var h = 0; for (var i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0; return (h % 7) + 1; }
  function padInfo(pad, mode, bank) {
    mode = mode || M.mode; bank = bank == null ? curBank() : bank;
    var info = { pad: pad, mode: mode, bank: bank, kind: 'empty', label: '', sub: '', color: '', loop: false, state: 'idle', pos: 0, missing: false, blocked: false };
    if (mode === 'notes' || mode === 'chords') {
      var pn = padNotes(mode, bank, pad);
      if (!pn) return info;
      info.kind = mode === 'notes' ? 'note' : 'chord';
      info.label = pn.label; info.sub = pn.sub; info.midi = pn.midi;
      info.color = (App.colors && App.colors.forPitch && App.colors.forPitch(pn.root)) || 'var(--sl-accent)';
      info.blocked = !!(App.scaleLock && pn.midi.every(function (m) { return !App.scaleLock.allows(m); }));
      return info;
    }
    var slot = M.slots[key(bank, pad)];
    if (!slot) return info;
    var smp = samples[slot.id], kit = slot.id.indexOf('kit:') === 0 ? KIT_BY[slot.id.slice(4)] : null;
    info.kind = 'sample'; info.label = slot.name; info.slot = slot;
    info.loop = mode === 'clips' || !!slot.sync;
    info.sync = !!slot.sync;
    info.sub = slot.sync ? slot.bars + (slot.bars === 1 ? ' bar' : ' bars') : kit || !smp || !smp.buf ? '' : secs(region(slot, smp).dur);
    info.color = 'var(--sl-deg-' + (kit ? FAM_DEG[kit.fam] : hashDeg(slot.id)) + ')';
    info.missing = !!(smp && smp.missing);
    info.loading = !smp || (!smp.buf && !smp.missing);
    var e = renders[key(bank, pad)];
    info.rendering = !!(e && e.pendingSig);
    var cs = clipState(bank, pad);
    if (cs) { info.state = cs.state; info.pos = cs.pos; }
    return info;
  }
  function state() {
    var now = G && G.ctx ? G.ctx.currentTime : 0, b = T.running ? beatAt(now) : 0, L = patLen();
    return {
      running: T.running, recording: T.recording, counting: T.running && b < 0,
      beat: b, bpm: T.bpm, bpb: T.bpb, patBeats: L, pos: T.running && b >= 0 ? mod(b, L) / L : 0,
      count: T.running && b < 0 ? Math.floor(b) + T.bpb + 1 : 0,
      repeat: M.set.repOn, canUndo: undoStack.length > 0, undoLabel: undoStack.length ? undoStack[undoStack.length - 1].label : '',
      events: M.pat.events.length, rendering: rendering, renders: renderCount, audio: ready(),
      locked: !!(G && G.ctx && G.ctx.state !== 'running' && lockedAt)
    };
  }
  // the sound of a pad for the editor: {slot, name, dur, peaks, chans, sr, onset, bpmNow}
  function wave(bank, pad) {
    var slot = M.slots[key(bank, pad)], smp = slot && samples[slot.id];
    if (!slot || !smp || !smp.buf) return null;
    return { slot: slot, dur: smp.dur, sr: smp.buf.sampleRate, peaks: peaksOf(smp), chans: chansOf(smp.buf), onset: smp.onset, kit: !!smp.kit, region: region(slot, smp) };
  }
  // hear a pad from its beat start (the editor's Play button), whatever the mode
  function audition(bank, pad) {
    var c = audio();
    if (!c) return null;
    var k = key(bank, pad), slot = M.slots[k];
    if (!slot) return null;
    var was = slot.sync, v;
    if (was) { // once through at the tempo, not a launch
      var pl = syncPlan(bank, pad);
      voices.forEach(function (x) { if (x.kind === 'hit' && x.bank === bank && x.pad === pad) fadeVoice(x, c.currentTime, 0.012); });
      v = playBuffer({ buf: pl.buf, offset: pl.offset, dur: pl.dur, rate: pl.rate, fadeIn: pl.fadeIn, fadeOut: pl.fadeOut, when: c.currentTime, gain: velGain(100) * slot.vol, bank: bank, pad: pad, kind: 'hit' });
      note({ type: 'sample', bank: bank, pad: pad, id: slot.id, vel: 100, when: c.currentTime, offset: pl.offset, dur: pl.dur, rate: pl.rate, sync: true, src: 'audition' });
      return v;
    }
    return fireSlot(bank, pad, 100, c.currentTime, 'audition');
  }
  function stopAudition(bank, pad) {
    if (!G) return;
    voices.forEach(function (x) { if (x.kind === 'hit' && x.bank === bank && x.pad === pad) fadeVoice(x, G.ctx.currentTime, 0.03); });
  }

  // ======================================================================
  // TEMPO, KEY
  // ======================================================================

  var taps = [];
  // tap tempo (the Menu button): the average of the last four taps
  function tap(at) {
    var now = at == null ? performance.now() : at;
    if (taps.length && now - taps[taps.length - 1] > 2000) taps = [];
    taps.push(now);
    if (taps.length > 5) taps.shift();
    if (taps.length < 2) return null;
    var bpm = clamp(Math.round(60000 / ((taps[taps.length - 1] - taps[0]) / (taps.length - 1))), 30, 280);
    setTempo(bpm);
    return bpm;
  }
  function setTempo(bpm) {
    bpm = clamp(Math.round(bpm), 30, 280);
    App.store.set('met.bpm', bpm);            // the ONE tempo of the app
    emit('tempo', { bpm: bpm, source: 'beatpad' });
    return bpm;
  }
  function onTempo(bpm) {
    bpm = clamp(Math.round(+bpm), 30, 280);
    if (!(bpm >= 30) || bpm === T.bpm) return;
    var c = G && G.ctx, now = c ? c.currentTime : 0;
    if (T.running && c) {
      var nowB = beatAt(now);
      T.aT = now; T.aB = nowB; T.bpm = bpm;   // the beat goes on from where it is, at the new speed
      // loops that are sounding follow at once (a touch of pitch until their new copy is in)
      Object.keys(clips).forEach(function (k) {
        clips[k].voices.forEach(function (it) {
          if (it.sync && !it.v.done) { try { it.v.src.playbackRate.setValueAtTime(it.base * (bpm / it.bpm), now); } catch (e) { /* ended */ } }
        });
      });
      var m = met();
      if (m && m.running() && m.sync) { // the click stays on the Beat Pad's beat
        var nb = Math.ceil(beatAt(now + 0.26));
        m.sync(timeAt(nb), mod(nb, T.bpb));
      }
    } else T.bpm = bpm;
    if (c && G.delay) G.delay.delayTime.setTargetAtTime(delayTime(), now, 0.08);
    renderSoon();
    emit('bp:state', { what: 'tempo' });
  }
  function keyStep(d) {
    var k = appKey();
    emit('fb:set', { source: 'beatpad', root: mod(k.root + d, 12) });
  }
  function scaleStep(d) {
    var k = appKey(), order = Theory.SCALE_ORDER || Object.keys(Theory.SCALES), i = order.indexOf(k.scale);
    emit('fb:set', { source: 'beatpad', scale: order[mod((i < 0 ? 0 : i) + d, order.length)] });
  }

  // ======================================================================
  // WIRING (bus listeners are registered once, when the script loads; none
  // of them does anything until the page was shown)
  // ======================================================================

  var shown = false;
  // the page is shown: read the model, make the kit, decode the sounds on the pads
  function show() {
    loadModel();
    readClock();
    var first = !shown;
    shown = true;
    var p = ensureKit().then(function () {
      var ids = {};
      Object.keys(M.slots).forEach(function (k) { if (M.slots[k].id.indexOf('kit:') !== 0) ids[M.slots[k].id] = true; });
      return Promise.all(Object.keys(ids).map(function (id) { return loadSample(id).catch(function () { return null; }); }));
    }).then(function () { renderAll(); });
    if (first) sweepStore();
    return p;
  }
  function hide() {
    stop('hide');
    if (G) {
      var now = G.ctx.currentTime;
      voices.slice().forEach(function (v) { fadeVoice(v, now, 0.05); });
      if (synth) synth.allNotesOff();
      expr({ bend: 0, wide: 0, vib: 0, cutoff: 1, res: 0, rev: 0, dly: 0, fb: 0 });
    }
    midiAllOff();
    flushSaves();
  }

  App.on('tempo', function (d) { if (shown && d && d.bpm) onTempo(d.bpm); }, true);
  App.on('sig', function () {
    if (!shown) return;
    var was = T.bpb;
    if (T.running) stop('sig');
    readClock();
    if (was !== T.bpb) { renderSoon(0); emit('bp:model', { what: 'sig' }); }
  });
  App.on('transport:claim', function (d) {
    // the click is the Beat Pad's own click: every other transport takes the beat away
    if (!d || d.owner === 'beatpad' || d.owner === 'met' || metBusy) return;
    if (T.running) stop('claim');
  }, true);
  App.on('met:state', function (d) {
    if (metBusy || !shown || !T.running || !d) return;
    var m = met();
    if (d.running && m && m.sync && G) {
      // the click was switched on by hand while the beat runs: it joins the beat, on the right count
      var nb = Math.ceil(beatAt(G.ctx.currentTime + 0.26));
      m.sync(timeAt(nb), mod(nb, T.bpb));
    } else if (!d.running) T.metMine = false;
  });
  App.on('fb:set', function () { if (shown) { emit('bp:model', { what: 'key' }); } });
  App.on('scale:lock', function () { if (shown) emit('bp:model', { what: 'key' }); });
  App.on('scale:boundary', function () {
    // the key or the lock moved under held notes: the synth voices were stopped by the app
    for (var p in held) if (held[p].notes) held[p].notes = [];
    // and a bend that is held now means another place: the next note asks again, the cable hears it now
    bendAims = {}; bendAim = 0;
    if (shown && G) midiBend(true);
  });
  // a save waits a quarter second (many changes in one drag = one write): a reload, a closed window or a
  // phone that puts the app away inside that time must not lose the pad that was just set
  window.addEventListener('pagehide', function () { if (shown) flushSaves(); });
  document.addEventListener('visibilitychange', function () { if (shown && document.hidden) flushSaves(); });

  var api = {
    MODES: MODES, BANKS: BANKS, PAD_NAMES: PAD_NAMES, NOTE_ORDER: NOTE_ORDER, GRID: GRID, QUANTS: QUANTS, RATES: RATES, KIT: KIT, SR: SR,
    DB_NAME: DB_NAME,
    get model() { loadModel(); return M; },
    get log() { return log; },
    get held() { return held; },
    show: show, hide: hide,
    audio: audio, ready: ready,
    curBank: function () { loadModel(); return curBank(); },
    setBank: setBank,
    bankStep: function (d, wrap) { var n = curBank() + d; return setBank(wrap ? mod(n, 4) : clamp(n, 0, 3)); },
    setMode: setMode, setSetting: setSetting,
    padInfo: padInfo, padNotes: padNotes, kindOf: kindOf, state: state, wave: wave,
    press: press, release: release, pressure: pressure, releaseAll: releaseAll, cancelPress: cancelPress,
    start: start, stop: stop, toggle: toggle, record: record, panic: panic,
    clearPattern: clearPattern, setPatBars: setPatBars, editPattern: editPattern, patLen: function () { loadModel(); return patLen(); },
    setRepeat: setRepeat,
    tap: tap, setTempo: setTempo, keyStep: keyStep, scaleStep: scaleStep,
    expr: expr,
    assignFile: assignFile, removeSlot: removeSlot, swapSlots: swapSlots, editSlot: editSlot, resetKit: resetKit, setSlot: setSlot,
    audition: audition, stopAudition: stopAudition,
    undo: undo,
    midiPorts: midiPorts, setMidiOut: setMidiOut, setMidiOpt: setMidiOpt, lumiName: lumiName,
    renderAll: renderAll,
    // for the tests: the clock, a sound by id, the stretched copies
    _: { T: T, beatAt: beatAt, timeAt: timeAt, samples: samples, renders: renders, clips: clips, store: store, tick: tick,
      loadSample: loadSample, target: target, region: region, flush: flushSaves, voices: function () { return voices; }, synth: function () { return synth; } }
  };
  window.SLBeatEngine = api;
  if (window.App) App.beatEngine = api;
})();
