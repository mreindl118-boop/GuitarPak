/* soundLAB: YOUR VOICE PLAYS (3.6; window.SLVoiceNotes). The owner: "I want to add the features from vochlea". A hummed or
 * sung tune becomes notes: this file listens fast and decides which note is meant, and when. Pure: no DOM, no audio graph,
 * no App; the audio thread (js/voice-notes-worklet.js), the page and Node (tests/voicenotes.test.js) run the same code.
 *
 * ear(rate) -> {push(samples) -> [frames]}: the voice in looks of 5 thousandths of a second: {t, midi (NaN = no tone),
 *   clarity, rms}. The Voice page's own listener (js/vocal.js) waits for a tenth of a second of sound to be sure; a player
 *   cannot wait. So the same pitch finder (SLPitchDetector, with `near`) reads only the newest period or two, and the same
 *   tracker (SLVoiceDSP.tracker) decides one look late instead of three.
 * notes(set) -> {push(frame) -> [events], set({...}), stop() -> [events]}: which note is meant.
 *   events {on: note, vel, t} | {off: note, t} | {bend: half steps, t} | {level: 0..1, t}
 *   mask     the 12 notes of an octave that may sound (the key), or null = all of them
 *   care     0 = fast .. 1 = clean: how long a note must stand still before it counts, and how far the voice must leave a
 *            note before it counts as left. Singers slide into notes and swing around them: a player that believes every
 *            moment stutters, one that waits for certainty comes late. That is the one choice there is.
 *   shift    octaves up or down; bends true = the voice's slides and vibrato as bends around the note
 * A NOTE STARTS when the voice has a tone that stands still. It CHANGES when the voice has left it (past half way to the
 * next note of the key, and a bit, see `care`) and stands still again, so the notes a slide runs through stay silent. It
 * is STRUCK AGAIN when the voice dips and comes back ("da da da") on the same note. It ENDS with the tone.
 *
 * chord(note, scale, four, before) -> {low, hand: [3 notes]}: the chord of the key on a sung note, as a player has it. */
(function (root, factory) {
  'use strict';
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('./pitch-detector.js') : root && root.SLPitchDetector, node ? require('./voice-dsp.js') : root && root.SLVoiceDSP);
  if (node) module.exports = api;
  if (root) root.SLVoiceNotes = api;
})(typeof window !== 'undefined' ? window : (typeof registerProcessor === 'function' ? globalThis : null), function (Pitch, DSP) {
  'use strict';
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function dB(x) { return 20 * Math.log(Math.max(x, 1e-7)) / Math.LN10; }

  // ---------------- listening ----------------
  // HOLES. When the browser's microphone buffer runs dry it plays a few thousandths of a second of EXACT zeros, and then goes
  // on where it was: nothing of the voice is lost, it only comes later (js/sidetone-dsp.js smooths the same holes over for
  // Hear myself). Left in, each one of 10 ms and more struck the note again. So a run of zeros, from HOLE samples on and up
  // to DRY seconds, is taken out as if it had never been there. Longer = the input really is silent.
  var LOOK = 0.0053, WIN = 0.034, NEAR = 0.008, FLOOR = 0.0016, HOLE = 24, DRY = 0.06;
  function ear(sr, o) {
    o = o || {};
    var dec = Math.max(1, Math.round(sr / 15000)), rate = sr / dec, hop = Math.max(8, Math.round(rate * LOOK)), win = Math.round(rate * WIN);
    var ring = new Float32Array(win), n = 0, k = 0, acc = 0, time = 0, e = [0, 0, 0], eNow = 0, eN = 0, zeros = 0, dry = Math.round(sr * DRY);
    var track = DSP.tracker({ lag: 1, gate: o.gate || 0.003 });
    // under 60 Hz is the room, over 2200 Hz there is no pitch to find: two small filters
    var hp = { x: 0, y: 0, a: Math.exp(-2 * Math.PI * 55 / sr) }, w = Math.tan(Math.PI * Math.min(2200, sr * 0.2) / sr), q = Math.SQRT2, d0 = 1 / (1 + q * w + w * w);
    var b0 = w * w * d0, a1 = 2 * (w * w - 1) * d0, a2 = (1 - q * w + w * w) * d0, x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    function look(out) {
      e.shift(); e.push(eNow / (eN || 1)); eNow = 0; eN = 0;
      var rms = Math.sqrt((e[0] + e[1] + e[2]) / 3), c = null, fr;
      if (rms > FLOOR) c = Pitch.candidates(ring, rate, { near: NEAR, minFrequency: o.minFrequency || 65, maxFrequency: o.maxFrequency || 1100, noiseFloor: FLOOR * 0.5 });
      fr = track.push({ t: time, rms: rms, cands: c ? c.list : [] });
      if (fr) out.push({ t: fr.t, midi: fr.midi, clarity: fr.clarity, rms: fr.rms });
    }
    // one sample; i = its place in the block that began at time `at` (none = count along)
    function one(x, i, at, out) {
      var v = x, y = hp.a * (hp.y + v - hp.x); hp.x = v; hp.y = y; eNow += y * y; eN++;
      v = b0 * (y + 2 * x1 + x2) - a1 * y1 - a2 * y2; x2 = x1; x1 = y; y2 = y1; y1 = v;
      acc += v;
      if (++k < dec) return;
      ring.copyWithin(0, 1); ring[win - 1] = acc / dec; acc = 0; k = 0;
      if (++n >= hop) { n = 0; time = at != null ? at + (i + 1) / sr : time + hop * dec / sr; look(out); }
    }
    return {
      look: hop * dec / sr,
      push: function (x, at) {
        var out = [], i, j;
        for (i = 0; i < x.length; i++) {
          // a zero waits until it is clear what it is: a few are sound, more are a hole, a lot is silence (from its beginning)
          if (x[i] === 0) { if (++zeros < dry) continue; if (zeros === dry) for (j = dry - 1; j > 0; j--) one(0, i - j, at, out); one(0, i, at, out); continue; }
          if (zeros < HOLE) for (j = zeros; j > 0; j--) one(0, i - j, at, out);
          zeros = 0; one(x[i], i, at, out);
        }
        return out;
      },
      reset: function () { ring.fill(0); e = [0, 0, 0]; zeros = 0; track.reset(); }
    };
  }

  // ---------------- deciding ----------------
  var HANG = 0.042;       // a tone may be gone this long before its note ends (a "d", a crack in the voice)
  var AGAIN = 0.09;       // no note is struck again sooner than this
  var DEEP = 0.35;       // how deep a voice dips between two strikes of one note, when its vibrato is wide
  function notes(o) {
    var s = { mask: null, care: 0.5, shift: 0, bends: false }, cur = null, wait = null, go = null, past = [], gone = null, away = 9, usual = null, heard = 0, level = -1, bendNow = 0, off = 0, under = 0;
    function set(x) { for (var k in x) if (k in s) s[k] = x[k]; s.care = clamp(+s.care || 0, 0, 1); s.shift = Math.round(+s.shift || 0); }
    function may(n) { return !s.mask || !!s.mask[((n % 12) + 12) % 12]; }
    function none() { return s.mask && !s.mask.some(Boolean); }
    // the note of the key next to a pitch
    function near(p) { var r = Math.round(p), i; for (i = 0; i < 7; i++) { var a = r - i, b = r + i, A = may(a), B = may(b); if (A && B) return Math.abs(p - a) <= Math.abs(p - b) ? a : b; if (A) return a; if (B) return b; } return r; }
    function next(n, dir) { for (var i = 1; i < 13; i++) if (may(n + dir * i)) return n + dir * i; return n + dir; }
    // the note meant at p while n sounds: n, until the voice is past half way to its neighbour and a bit
    function meant(p, n) {
      var d = p - n, m = d > 0 ? next(n, 1) : next(n, -1), gap = Math.abs(m - n);
      return Math.abs(d) > gap * (0.56 + 0.18 * s.care) ? near(p) : n;
    }
    // how fast the pitch moves, in half steps a second, over the last look or two
    function speed(fr) { var i = past.length - 1, a; if (i < 0) return 1e3; a = fr.t - past[i].t < 0.0095 && i ? past[i - 1] : past[i]; return Math.abs(fr.midi - a.midi) / (fr.t - a.t); }
    // vibrato: within the last quarter of a second the voice was on both sides of its note, this far (`own`: in this note, past its first tenth of a second, where a voice slides in)
    function swings(far, own) { var i, d, up = 0, down = 0, t = past.length ? past[past.length - 1].t : 0; for (i = past.length - 1; i >= 0 && t - past[i].t < 0.25 && !(own && past[i].t < cur.t + 0.1); i--) { d = past[i].midi - cur.n - off; up = Math.max(up, d); down = Math.min(down, d); } return up > far && down < -far; }
    // how strong, 0..1, against how loud this voice usually is at this microphone (0.65): nobody has to set a level
    function strength(rms) { return usual === null ? 0.65 : clamp(0.65 + (dB(rms) - usual) / 24, 0, 1); }
    function know(fr) { if (fr.t - cur.t < 0.06) return; heard++; var v = dB(fr.rms); usual = usual === null ? v : usual + (v - usual) * Math.max(0.0013, 1 / heard); }
    // (a voice is often still swelling when its note is known, above all out of silence: a note is never a whisper)
    function start(n, fr, out) { var v = Math.max(cur ? 0.2 : 0.3, strength(fr.rms)); cur = { n: n, out: n + 12 * s.shift, t: fr.t, top: fr.rms, low: 0 }; out.push({ on: cur.out, vel: Math.round(24 + 103 * v), t: fr.t }); wait = null; go = null; }
    function end(t, out) { if (cur) out.push({ off: cur.out, t: t }); cur = null; go = null; if (bendNow) { bendNow = 0; out.push({ bend: 0, t: t }); } }
    function push(fr) {
      var out = [], on = isFinite(fr.midi) && fr.clarity > 0.6 && !none(), p = fr.midi, v, n, old, calm, again, was = past.length ? past[past.length - 1] : null;
      // 20 dB under the note just sung is no voice any more: the room ringing on, or the synth itself out of a loudspeaker
      under = cur ? cur.top * 0.1 : under * 0.993; if (fr.rms < under) on = false;
      if (!on) {
        wait = null; go = null; if (gone === null) gone = fr.t; away = Math.min(away, fr.rms);
        if (fr.t - gone > 0.012) past = [];
        if (cur && fr.t - gone >= HANG) end(fr.t, out);
        return out;
      }
      old = gone; gone = null;
      v = speed(fr); past.push(fr); if (past.length > 60) past.shift();
      if (!cur) {
        // the first note: a tone that stands still and does not swell any more, or one that has been on its way long enough
        if (!wait) wait = { t: fr.t, calm: null };
        calm = v < 24 - 14 * s.care && was && fr.rms < was.rms * 1.16;
        if (!calm) wait.calm = null; else if (wait.calm === null) wait.calm = fr.t;
        if ((calm && fr.t - wait.calm >= 0.03 * s.care) || fr.t - wait.t >= 0.045 + 0.085 * s.care) { off = 0; start(near(p), fr, out); }
        return out.concat(move(fr, v));
      }
      // struck again: the tone was away for a moment, or the voice dipped, and it came back. Back is when it has risen out
      // of there: an "m" before the next note hums on a moment at the old pitch, down where the dip is
      again = false;
      if (old !== null) { if (fr.t - old > 0.016) { cur.back = fr.t; if (!cur.low || away <= cur.low) { cur.low = away; cur.lowT = fr.t; } } away = 9; }
      if (fr.rms < cur.top * 0.62) { if (!cur.low || fr.rms < cur.low) { cur.low = fr.rms; cur.lowT = fr.t; } }
      else if (!cur.low) cur.top = Math.max(fr.rms, cur.top * 0.997);
      // (a wide vibrato makes a voice louder and softer all the time: there only a deep dip counts)
      if (cur.low && fr.rms > cur.low * 1.5) { if (fr.t - cur.lowT < 0.09 && (cur.low < cur.top * DEEP || !swings(0.45, true))) again = true; cur.low = 0; cur.top = fr.rms; cur.back = 0; }
      if (cur.back) { if (fr.rms > cur.top * 0.5) { again = true; cur.back = cur.low = 0; } else if (fr.t - cur.back > 0.09) cur.back = 0; }
      if (again && fr.t - cur.t > AGAIN) { cur.again = fr.t; cur.calm = null; }
      n = meant(p, cur.n); calm = v < 20;
      if (n !== cur.n) {
        // on the way to another note: it counts once the voice stands still there, or has stayed long enough
        if (go && go.n !== cur.n && Math.abs(p - go.n) < 0.7) n = go.n;      // (a pitch between two notes is not two notes)
        if (!go || go.n !== n) go = { n: n, t: fr.t, calm: null };
        if (!calm) go.calm = null; else if (go.calm === null) go.calm = fr.t;
        if ((calm && fr.t - go.calm >= (swings(0.2) ? 0.065 : 0.03 * s.care)) || fr.t - go.t >= 0.04 + 0.1 * s.care) change(n, fr, out);
      } else {
        go = null;
        if (cur.again) { if (!calm) cur.calm = null; else if (cur.calm == null) cur.calm = fr.t; if (calm && fr.t - cur.calm > 0.009) change(n, fr, out); else if (fr.t - cur.again > 0.08) cur.again = 0; }
      }
      return out.concat(move(fr, v));
    }
    // the new note first, then the old one goes: one line without a hole (the same note: the other way round)
    function change(n, fr, out) { var old = cur.out, same = n === cur.n; if (same) out.push({ off: old, t: fr.t }); start(n, fr, out); if (!same) out.push({ off: old, t: fr.t }); }
    // what goes with a note: how loud the voice is, and its slides and vibrato. Nobody sings a note dead on: a steady
    // distance from it is the singer, not a bend, and is taken out within a fifth of a second
    function move(fr, v) {
      var out = [], x, b; if (!cur) return out;
      know(fr);
      x = Math.round(strength(fr.rms) * 100) / 100; if (Math.abs(x - level) >= 0.02) { level = x; out.push({ level: x, t: fr.t }); }
      b = fr.midi - cur.n; if (fr.t === cur.t && Math.abs(b) <= 0.5) off = b;
      if (Math.abs(b - off) < 0.7 && v < 20) off = clamp(off + (b - off) * 0.03, -0.5, 0.5);
      if (!s.bends) return out;
      b = Math.round((b - off) * 50) / 50; if (b !== bendNow) { bendNow = b; out.push({ bend: b, t: fr.t }); }
      return out;
    }
    set(o || {});
    return { push: push, set: set, stop: function () { var out = []; end(0, out); past = []; wait = null; gone = null; level = -1; return out; }, get now() { return cur ? cur.out : null; } };
  }

  // ---------------- a chord on a sung note ----------------
  // The chord of the key that stands on note n (every second note of the scale on top of it), the way a keyboard player has
  // it: n itself low in the left hand, three notes in the right hand around middle C: the chord's own three, or with `four`
  // its 3rd, 5th and 7th. Each time the three are as near as they can be to where the hand was (`before`): chords that
  // follow each other move a little, they do not jump. scale = 12 booleans, seven true. A note outside it has no chord: null
  function chord(n, scale, four, before) {
    var pc = ((n % 12) + 12) % 12, up = [], i, k, low = n, best = null, far = 1e9; if (!scale[pc]) return null;
    for (i = 0; i < 12; i++) if (scale[(pc + i) % 12]) up.push((pc + i) % 12);
    var three = (four ? [2, 4, 6] : [0, 2, 4]).map(function (k) { return up[k % up.length]; });
    for (i = 0; i < 3; i++) {
      var m = 53 + (three[i] - 53 % 12 + 12) % 12, h = [m], d;      // (from F3 up)
      for (k = 1; k < 3; k++) h.push(h[k - 1] + ((three[(i + k) % 3] - h[k - 1]) % 12 + 12) % 12);
      d = before ? h.reduce(function (a, x, j) { return a + Math.abs(x - before[j]); }, 0) : Math.abs(h[0] + h[1] + h[2] - 3 * 62);
      if (d < far) { far = d; best = h; }
    }
    while (low > 49) low -= 12; while (low < 38) low += 12;
    return { low: low, hand: best };
  }

  // the two together: samples in, events out (what the audio thread runs)
  function player(sr, o) { var e = ear(sr, o), d = notes(o); return { push: function (x, at) { var out = []; e.push(x, at).forEach(function (f) { d.push(f).forEach(function (v) { out.push(v); }); }); return out; }, set: d.set, stop: function () { e.reset(); return d.stop(); }, get now() { return d.now; } }; }

  return { ear: ear, notes: notes, player: player, chord: chord };
});
