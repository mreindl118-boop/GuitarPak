/* soundLAB - hear the chord of the moment in a stream of sound (pure maths, no DOM, no sound device).
 *
 * How it works, in plain steps:
 *   1. The sound arrives in small pieces (about 11 thousand samples a second, the key finder's rate).
 *   2. Every 46 ms the last 0.37 s become twelve "note buckets" (treble) plus twelve for the bass.
 *   3. The buckets are compared with every major, minor and diminished chord. Chords of the
 *      song's key win ties; a chord from outside the key must fit clearly better.
 *   4. A new chord takes over only once it has led for a short moment (about 0.14 s), so a
 *      passing melody note never flickers the lights. The change is dated back to when it began.
 *
 * Fast on purpose: a chord shows about half a second after it starts (the slice is short and
 * the smoothing light). The song's memory (chordfollow.js) makes later plays land on time.
 *
 * Chords are {root: 0-11, q: 'maj'|'min'|'dim'}; code(c) = 'root:q' (e.g. '7:min' = G minor).
 *
 * Browser: window.KLChordTrack.  Node: module.exports.
 */
(function () {
  'use strict';
  var KF = (typeof window !== 'undefined' && window.KLKeyFinder) || (typeof require === 'function' ? require('./keyfinder.js') : null);

  var N = 4096, HOP = 512;
  var QUAL = { maj: [0, 4, 7], min: [0, 3, 7], dim: [0, 3, 6] };
  var PARENT = { major: 0, minor: 3, mixolydian: 5, dorian: 10, lydian: 7, phrygian: 8 };
  var MAJOR = [0, 2, 4, 5, 7, 9, 11];
  var DEFAULTS = {
    fmin: 65, fmax: 2000,      // Hz used for the treble buckets
    bassMax: 260,              // Hz: below this also counts as bass
    tau: 0.16,                 // seconds of smoothing on the buckets
    hold: 3,                   // slices a new chord must lead (3 x 46 ms)
    margin: 0.02,              // ... by at least this much
    outside: 0.07,             // a chord outside the key must fit this much better
    bassBonus: 0.09,           // the bass on the chord's root helps it
    minFit: 0.55,              // below this nothing is a chord (drums, speech, silence)
    quiet: 1e-6                // mean power under this = silence
  };

  function mod12(n) { return ((n % 12) + 12) % 12; }
  function code(c) { return c ? c.root + ':' + c.q : ''; }
  function parse(s) { var m = /^(\d{1,2}):(maj|min|dim)$/.exec(String(s || '')); return m && +m[1] < 12 ? { root: +m[1], q: m[2] } : null; }
  function tones(c) { return c ? QUAL[c.q].map(function (i) { return (c.root + i) % 12; }) : []; }
  function same(a, b) { return !!a && !!b && a.root === b.root && a.q === b.q; }

  // the chords that belong to a key: the seven chords of its seven notes, plus the
  // usual borrowed ones (the major V of a minor key, bVII / IV / iv)
  function keyChords(key) {
    var out = {};
    if (!key || !(key.pc >= 0)) return out;
    var set = mod12(key.pc + (PARENT[key.mode] || 0)), notes = MAJOR.map(function (i) { return (set + i) % 12; });
    var qs = ['maj', 'min', 'min', 'maj', 'maj', 'min', 'dim'];
    for (var d = 0; d < 7; d++) out[notes[d] + ':' + qs[d]] = 1;
    var t = key.pc;
    if (key.mode === 'minor' || key.mode === 'dorian' || key.mode === 'phrygian') { out[mod12(t + 7) + ':maj'] = 1; out[mod12(t + 5) + ':maj'] = 1; }
    if (key.mode === 'major' || key.mode === 'mixolydian' || key.mode === 'lydian') { out[mod12(t + 10) + ':maj'] = 1; out[mod12(t + 5) + ':min'] = 1; }
    return out;
  }

  // all 36 chord shapes, unit length (root a little heavier, as the ear hears it)
  var SHAPES = [];
  (function () {
    ['maj', 'min', 'dim'].forEach(function (q) {
      for (var r = 0; r < 12; r++) {
        var v = new Float64Array(12), w = [1, 0.85, 0.75], n = 0, i;
        QUAL[q].forEach(function (s, j) { v[(r + s) % 12] = w[j]; });
        for (i = 0; i < 12; i++) n += v[i] * v[i];
        n = Math.sqrt(n);
        for (i = 0; i < 12; i++) v[i] /= n;
        SHAPES.push({ root: r, q: q, v: v, code: r + ':' + q });
      }
    });
  })();

  function create(options) {
    var o = {}, k;
    for (k in DEFAULTS) o[k] = options && typeof options[k] === 'number' ? options[k] : DEFAULTS[k];
    var sr = 0, pend = new Float32Array(N), fill = 0, endPos = null;
    var re = new Float64Array(N), im = new Float64Array(N), win = null;
    var tre = new Float64Array(12), bas = new Float64Array(12), sTre = new Float64Array(12), sBas = new Float64Array(12);
    var inKey = {}, keyPcs = null, kAcc = new Float64Array(12), cur = null, curSince = null, cand = null, last = null, frames = 0, tuning = 0, tx = 0, ty = 0, fixedTuning = false;

    function setKey(key) {
      inKey = keyChords(key);
      keyPcs = null;
      if (key && key.pc >= 0) { var set = mod12(key.pc + (PARENT[key.mode] || 0)); keyPcs = MAJOR.map(function (i) { return (set + i) % 12; }); }
    }
    function restart() { tx = ty = 0; for (var j = 0; j < 12; j++) kAcc[j] = 0; if (!fixedTuning) tuning = 0; fill = 0; endPos = null; cur = null; curSince = null; cand = null; last = null; for (var i = 0; i < 12; i++) { sTre[i] = 0; sBas[i] = 0; } }
    function hann() { win = new Float64Array(N); for (var i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1)); }

    // one slice -> treble + bass buckets (spectral peaks only: drums and hiss stay out)
    function slice(x) {
      var i, e = 0;
      if (!win) hann();
      for (i = 0; i < N; i++) { var v = x[i]; re[i] = v * win[i]; im[i] = 0; e += v * v; }
      for (i = 0; i < 12; i++) { tre[i] = 0; bas[i] = 0; }
      if (e / N < o.quiet) return false;
      KF.fft(re, im);
      var kMin = Math.max(2, Math.floor(o.fmin * N / sr)), kMax = Math.min(N / 2 - 2, Math.ceil(o.fmax * N / sr)), top = 0, mag = re;
      for (i = kMin - 1; i <= kMax + 1; i++) { mag[i] = Math.sqrt(re[i] * re[i] + im[i] * im[i]); if (mag[i] > top) top = mag[i]; }
      if (top <= 0) return false;
      var floor = top * 0.02;
      for (i = kMin; i <= kMax; i++) {
        if (!(mag[i] > floor && mag[i] > mag[i - 1] && mag[i] >= mag[i + 1])) continue;
        var a = Math.log(mag[i - 1] + 1e-12), b = Math.log(mag[i]), c = Math.log(mag[i + 1] + 1e-12), den = a - 2 * b + c;
        var sh = den === 0 ? 0 : Math.max(-0.5, Math.min(0.5, 0.5 * (a - c) / den));
        var f = (i + sh) * sr / N, amp = Math.sqrt(Math.exp(b - 0.25 * (a - c) * sh));
        var p0 = 69 + 12 * Math.log(f / 440) / Math.LN2, dev = p0 - Math.round(p0);
        if (!fixedTuning) { tx += amp * Math.cos(2 * Math.PI * dev); ty += amp * Math.sin(2 * Math.PI * dev); }
        var p = p0 - tuning, near = Math.round(p), d = p - near, w = Math.cos(Math.PI * d);
        w *= w;
        var pc = mod12(near);
        if (f < o.bassMax) bas[pc] += amp * w;
        var oct = Math.log(f / 330) / Math.LN2;
        tre[pc] += amp * w * Math.exp(-0.5 * (oct / 1.6) * (oct / 1.6));
      }
      return true;
    }

    // A recording tuned about half way between two notes (Everybody Wants to Rule the World
    // read D# Gm G# for D F#m G): its notes can be read as the ones above or the ones below.
    // The song's key says which: when the other reading puts clearly more of the sound on the
    // key's seven notes, take it (the buckets move one note over with it).
    function keyShare(v, sh) { var a = 0, n = 0, i; for (i = 0; i < 12; i++) n += v[i]; if (!(n > 0)) return 0; keyPcs.forEach(function (pc) { a += v[mod12(pc - sh)]; }); return a / n; }
    function checkSide() {
      if (fixedTuning || !keyPcs || Math.abs(tuning) < 0.3) return;
      var sh = tuning > 0 ? 1 : -1, now = keyShare(kAcc, 0), other = keyShare(kAcc, sh);
      if (other < now + 0.1) return;
      tuning -= sh;
      [kAcc, sTre, sBas].forEach(function (v) { var c = Array.from(v); for (var i = 0; i < 12; i++) v[mod12(i + sh)] = c[i]; });
      cand = null;
    }

    function unit(v) { var n = 0, i, out = new Float64Array(12); for (i = 0; i < 12; i++) n += v[i] * v[i]; n = Math.sqrt(n); if (n > 0) for (i = 0; i < 12; i++) out[i] = v[i] / n; return out; }

    function scores() {
      var t = unit(sTre), bmax = 0, i, list = [];
      for (i = 0; i < 12; i++) if (sBas[i] > bmax) bmax = sBas[i];
      var any = false; for (i = 0; i < 12; i++) if (t[i] > 0) { any = true; break; }
      if (!any) return null;
      var hasKey = false; for (k in inKey) { hasKey = true; break; }
      SHAPES.forEach(function (s) {
        var fit = 0;
        for (var j = 0; j < 12; j++) fit += s.v[j] * t[j];
        var sc = fit + (bmax > 0 ? o.bassBonus * sBas[s.root] / bmax : 0);
        if (hasKey && !inKey[s.code]) sc -= o.outside;
        if (s.q === 'dim' && !inKey[s.code]) sc -= 0.05;
        list.push({ root: s.root, q: s.q, code: s.code, fit: fit, score: sc });
      });
      list.sort(function (a, b) { return b.score - a.score; });
      return list;
    }

    function decide(t, out) {
      var list = scores();
      if (!list) { last = null; return; }
      var best = list[0], curScore = -9;
      if (cur) for (var i = 0; i < list.length; i++) if (list[i].code === code(cur)) { curScore = list[i].score; break; }
      last = { t: t, best: best.code, fit: Math.round(best.fit * 100) / 100, cur: code(cur) };
      if (best.fit < o.minFit) { cand = null; return; }
      if (cur && best.code === code(cur)) { cand = null; return; }
      if (best.score - curScore < o.margin) return;
      if (cand && cand.code === best.code) cand.n++;
      else cand = { code: best.code, n: 1, since: t };
      if (!cur && frames <= 16 && keyPcs && !fixedTuning) return;   // the first chord waits ~0.7 s, until the tuning side is settled
      if (cand.n >= o.hold || !cur) {
        var was = cur, at = Math.max(curSince === null ? 0 : curSince + 0.2, cand.since - 0.5 * o.tau);
        cur = parse(cand.code); curSince = at; cand = null;
        out.push({ type: 'chord', t: Math.round(at * 100) / 100, at: Math.round(t * 100) / 100, chord: { root: cur.root, q: cur.q }, from: was ? code(was) : '' });
      }
    }

    // samples: Float32Array (mono, -1..1) right after the last call's; rate: their sample rate;
    // end: the song position (s) of the LAST sample. Returns [{type:'chord', t, at, chord, from}].
    function feed(samples, rate, end) {
      var out = [];
      if (!samples || !samples.length || !(rate > 0) || !(end >= 0)) return out;
      if (sr && rate !== sr) { restart(); win = null; }
      sr = rate;
      var guess = endPos === null ? null : endPos + samples.length / sr;
      if (guess !== null && Math.abs(end - guess) > 1.5) { restart(); guess = null; }   // a seek
      endPos = guess === null ? end : guess + 0.1 * (end - guess);
      var alpha = 1 - Math.exp(-(HOP / sr) / o.tau), used = 0, len = samples.length, i;
      while (used < len) {
        var take = Math.min(N - fill, len - used);
        pend.set(samples.subarray(used, used + take), fill); fill += take; used += take;
        if (fill < N) break;
        var tEnd = endPos - (len - used) / sr, tMid = tEnd - N / (2 * sr);
        if (!fixedTuning && (tx || ty)) {   // the recording's tuning, learned as it plays
          var tn = Math.atan2(ty, tx) / (2 * Math.PI);
          while (tn - tuning > 0.5) tn -= 1;   // never jump a half step: a recording tuned
          while (tn - tuning < -0.5) tn += 1;  // near the middle stays on one side of it
          tuning = tn;
        }
        if (slice(pend)) {
          for (i = 0; i < 12; i++) { sTre[i] += alpha * (tre[i] - sTre[i]); sBas[i] += alpha * (bas[i] - sBas[i]); }
          frames++;
          for (i = 0; i < 12; i++) kAcc[i] += tre[i];
          if (frames % 8 === 0) checkSide();
          decide(tMid, out);
        } else {
          for (i = 0; i < 12; i++) { sTre[i] *= 1 - alpha; sBas[i] *= 1 - alpha; }
        }
        pend.copyWithin(0, HOP); fill = N - HOP;
      }
      return out;
    }

    function state() { return { chroma: Array.from(unit(sTre)).map(function (v) { return Math.round(v * 100) / 100; }), chord: cur ? { root: cur.root, q: cur.q } : null, since: curSince, cand: cand ? cand.code : '', last: last, frames: frames, rate: sr, pos: endPos }; }
    return { feed: feed, setKey: setKey, restart: restart, state: state, setTuning: function (s) { tuning = +s || 0; fixedTuning = true; }, tuning: function () { return tuning; }, options: o };
  }

  var api = { create: create, code: code, parse: parse, tones: tones, same: same, keyChords: keyChords, N: N, HOP: HOP, DEFAULTS: DEFAULTS };
  if (typeof window !== 'undefined') window.KLChordTrack = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
