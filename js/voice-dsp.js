/* soundLAB voice DSP (window.SLVoiceDSP) — the Voice page's two listeners.
 * Pure functions on PCM / candidate lists: no DOM, no audio graph, runs in
 * Node for tests (tests/voice-dsp.test.js).
 *
 * 1. PITCH TRACKER (tracker()): a fixed-lag Viterbi over the NSDF candidates
 *    from SLPitchDetector.candidates(), in the spirit of pYIN (Mauch & Dixon,
 *    ICASSP 2014): every frame keeps several possible periods instead of one
 *    hard pick, plus an "unvoiced" state, and the path that costs least over
 *    the next LAG frames wins. Costs: a weak period (low clarity), a jump in
 *    pitch (an octave jump costs extra), a voiced <-> unvoiced switch. So an
 *    octave slip in one frame is ignored, a breath does not chop a note, and a
 *    frame the single-pick detector calls "ambiguous" still gets the pitch
 *    that fits its neighbours. LAG frames of delay (about 50 ms) is the price.
 * 2. TONE (tone()): one frame's spectrum + cepstrum (Hann window, radix-2 FFT):
 *      cpp     cepstral peak prominence, dB: how far the voice's period stands
 *              out of the cepstrum. The most reliable single measure of a
 *              breathy vs clear voice in voice research (Hillenbrand 1994;
 *              Maryn & Weenink 2015). Our frame and scale are our own, so the
 *              bands below are calibrated on our test signals, not Praat's.
 *      h1h2    first minus second harmonic, dB. High = soft, airy fold
 *              closure; low or negative = pressed / squeezed.
 *      ring    energy 2-4 kHz against 0-2 kHz, dB: the "singer's formant"
 *              band (Sundberg) that makes a voice carry over a band.
 *      centroid spectral centre of gravity, Hz: dark vs bright.
 *    summary(list) = medians over a take; words(s) = plain words + one tip.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SLVoiceDSP = api;
})(typeof window !== 'undefined' ? window : (typeof registerProcessor === 'function' ? globalThis : null), function () {
  'use strict';

  // ---------------- pitch tracker ----------------
  var LAG = 3;            // frames of look-ahead before a frame is decided
  var SWITCH = 0.45;      // voiced <-> unvoiced
  var GATE_PEN = 2;       // voiced below the noise gate

  function jumpCost(a, b) {
    var d = Math.abs(a - b);
    var c = d <= 1 ? d * 0.12 : 0.12 + (d - 1) * 0.16;
    if (Math.abs(d - 12) < 0.7 || Math.abs(d - 19) < 0.7) c += 0.9; // octave / twelfth slips
    return Math.min(c, 5);
  }
  // cost of a period: weak = dear; one the single-pick rule would not take
  // (a sub-octave as strong as the real period) pays NONPICK on top
  var K = 6, NONPICK = 0.5;
  function emitVoiced(c, rms, gate, anyPick) {
    return (1 - c.clarity) * K + (anyPick && !c.pick ? NONPICK : 0) + (rms < gate ? GATE_PEN : 0);
  }
  function emitUnvoiced(fr, gate) {
    if (fr.rms < gate) return 0;
    var best = 0;
    (fr.cands || []).forEach(function (c) { if (c && c.clarity > best) best = c.clarity; });
    return Math.max(0, best - 0.6) * K; // even with a voiced period at clarity 0.8
  }

  /* tracker({lag, gate}) -> {push(frame) -> decided frame | null, flush() ->
   * [decided frames], reset()}
   *   frame in : {t, rms, cands: [{midiFloat, clarity, pick?}], ...anything else}
   *   frame out: the same object + midi (float, NaN = unvoiced), clarity (of
   *              the chosen period, 0 when unvoiced), track: true
   */
  function tracker(opts) {
    opts = opts || {};
    var lag = opts.lag == null ? LAG : Math.max(0, opts.lag | 0);
    var gate = opts.gate == null ? 0.004 : opts.gate;
    var win = [], prev = null; // prev = the last decided state {v, midi}

    function states(fr) {
      var s = [{ v: false, midi: NaN, clarity: 0, e: emitUnvoiced(fr, gate) }];
      var anyPick = (fr.cands || []).some(function (c) { return c && c.pick; });
      (fr.cands || []).forEach(function (c) {
        if (c && isFinite(c.midiFloat)) s.push({ v: true, midi: c.midiFloat, clarity: c.clarity, e: emitVoiced(c, fr.rms, gate, anyPick) });
      });
      return s;
    }
    function trans(a, b) {
      if (!a) return 0;
      if (a.v !== b.v) return SWITCH;
      return a.v ? jumpCost(a.midi, b.midi) : 0;
    }
    // Viterbi over the window from `prev`; returns the state chosen for win[0]
    function decideFirst() {
      var S = win.map(function (fr) { return fr._s || (fr._s = states(fr)); });
      var cost = S[0].map(function (s) { return trans(prev, s) + s.e; });
      var back = [];
      for (var k = 1; k < S.length; k++) {
        var nc = [], nb = [];
        for (var j = 0; j < S[k].length; j++) {
          var bi = 0, bv = Infinity;
          for (var i = 0; i < S[k - 1].length; i++) {
            var v = cost[i] + trans(S[k - 1][i], S[k][j]);
            if (v < bv) { bv = v; bi = i; }
          }
          nc.push(bv + S[k][j].e); nb.push(bi);
        }
        cost = nc; back.push(nb);
      }
      var at = 0;
      for (var m = 1; m < cost.length; m++) if (cost[m] < cost[at]) at = m;
      for (var b = back.length - 1; b >= 0; b--) at = back[b][at];
      return S[0][at];
    }
    function commit() {
      var fr = win[0], s = decideFirst();
      win.shift();
      prev = s;
      delete fr._s;
      fr.midi = s.v ? s.midi : NaN;
      fr.clarity = s.v ? s.clarity : 0;
      fr.track = true;
      return fr;
    }
    return {
      push: function (fr) {
        win.push(fr);
        return win.length > lag ? commit() : null;
      },
      flush: function () { var out = []; while (win.length) out.push(commit()); return out; },
      reset: function () { win = []; prev = null; },
      get lag() { return lag; }
    };
  }

  // ---------------- tone ----------------
  function fft(re, im) { // in place, length a power of 2
    var n = re.length, i, j = 0, k, len;
    for (i = 1; i < n; i++) {
      var bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { var t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    for (len = 2; len <= n; len <<= 1) {
      var ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
      for (i = 0; i < n; i += len) {
        var cr = 1, ci = 0;
        for (k = 0; k < len / 2; k++) {
          var a = i + k, b = a + len / 2;
          var xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
          re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
          var nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
        }
      }
    }
  }
  var hannCache = {};
  function hann(n) {
    if (!hannCache[n]) { var w = new Float32Array(n); for (var i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1)); hannCache[n] = w; }
    return hannCache[n];
  }
  function dB(x) { return 10 * Math.log(Math.max(x, 1e-20)) / Math.LN10; }

  /* tone(samples, sampleRate, f0Hz) -> {cpp, h1h2, ring, centroid} | null
   * samples: the latest frame (the last power of 2 <= its length is used,
   * at least 1024). f0Hz: the tracked pitch (h1h2 + the cepstral search use it).
   */
  function tone(samples, sr, f0) {
    if (!samples || !(sr > 1000) || !(f0 > 40)) return null;
    var n = 1;
    while (n * 2 <= samples.length && n < 4096) n *= 2;
    if (n < 1024) return null;
    var off = samples.length - n, w = hann(n), re = new Float64Array(n), im = new Float64Array(n), i, e = 0;
    for (i = 0; i < n; i++) { re[i] = samples[off + i] * w[i]; e += re[i] * re[i]; }
    if (e < 1e-9) return null;
    fft(re, im);
    var half = n / 2, P = new Float64Array(half + 1), hz = sr / n;
    for (i = 0; i <= half; i++) P[i] = re[i] * re[i] + im[i] * im[i];
    // centroid 80 Hz .. 8 kHz; band energies
    var s0 = 0, s1 = 0, lo = 0, hi = 0;
    for (i = 1; i <= half; i++) {
      var f = i * hz;
      if (f >= 80 && f <= 8000) { s0 += P[i]; s1 += P[i] * f; }
      if (f >= 50 && f < 2000) lo += P[i]; else if (f >= 2000 && f < 4000) hi += P[i];
    }
    var centroid = s0 > 0 ? s1 / s0 : NaN;
    var ring = lo > 0 ? dB(hi / lo) : NaN;
    // H1-H2: strongest bin within +-30% of f0 and of 2 f0
    function harm(h) {
      var a = Math.max(1, Math.floor(h * f0 * 0.7 / hz)), b = Math.min(half, Math.ceil(h * f0 * 1.3 / hz)), m = 0;
      for (var k = a; k <= b; k++) if (P[k] > m) m = P[k];
      return m;
    }
    var h1h2 = f0 * 2.6 < sr / 2 && f0 / hz >= 2.5 ? dB(harm(1)) - dB(harm(2)) : NaN;
    // real cepstrum of the dB spectrum
    // (Hillenbrand's CPP: the power cepstrum in dB, the spectrum floored 80 dB
    // under its peak so digital silence between harmonics cannot run away)
    var cr = new Float64Array(n), ci = new Float64Array(n), pmax = 0;
    for (i = 0; i <= half; i++) if (P[i] > pmax) pmax = P[i];
    var floor = pmax * 1e-8;
    for (i = 0; i <= half; i++) { cr[i] = dB(P[i] + floor); if (i > 0 && i < half) cr[n - i] = cr[i]; }
    fft(cr, ci);
    var qLo = Math.max(2, Math.floor(sr / 1100)), qHi = Math.min(half - 1, Math.ceil(sr / 60));
    var c = new Float64Array(qHi + 1);
    for (i = qLo; i <= qHi; i++) c[i] = 2 * dB(Math.abs(cr[i]) / n + 1e-9);
    // the peak near the tracked period (+-12 %), measured against the
    // regression line over the whole quefrency range
    var q0 = sr / f0, pa = Math.max(qLo, Math.floor(q0 * 0.88)), pb = Math.min(qHi, Math.ceil(q0 * 1.12)), pk = pa;
    if (pa >= pb) return { cpp: NaN, h1h2: h1h2, ring: ring, centroid: centroid };
    for (i = pa; i <= pb; i++) if (c[i] > c[pk]) pk = i;
    var mx = 0, my = 0, m = qHi - qLo + 1;
    for (i = qLo; i <= qHi; i++) { mx += i; my += c[i]; }
    mx /= m; my /= m;
    var num = 0, den = 0;
    for (i = qLo; i <= qHi; i++) { num += (i - mx) * (c[i] - my); den += (i - mx) * (i - mx); }
    var sl = den ? num / den : 0, line = my + sl * (pk - mx);
    return { cpp: c[pk] - line, h1h2: h1h2, ring: ring, centroid: centroid };
  }

  function median(a) {
    a = a.filter(function (x) { return x != null && isFinite(x); }).sort(function (x, y) { return x - y; });
    if (!a.length) return null;
    var h = a.length >> 1;
    return a.length % 2 ? a[h] : (a[h - 1] + a[h]) / 2;
  }
  // summary(list of tone() results) -> medians {cpp, h1h2, ring, centroid, n}
  function summary(list) {
    list = (list || []).filter(Boolean);
    if (list.length < 3) return null;
    var pick = function (k) { return median(list.map(function (x) { return x[k]; })); };
    return { cpp: pick('cpp'), h1h2: pick('h1h2'), ring: pick('ring'), centroid: pick('centroid'), n: list.length };
  }

  // Bands, calibrated in tests/voice-dsp.test.js on a harmonic voice-like
  // tone with growing breath noise (and checked on the sung WAV suite).
  var BANDS = {
    cpp: { clear: 21.5, airy: 19 },       // dB: >= clear = Clear, >= airy = A little airy, else Breathy
    h1h2: { airy: 14, pressed: 0 },       // dB: > airy = Soft, < pressed = Pressed, else Balanced
    ring: { strong: -12, some: -22 },     // dB: >= strong = Strong ring, >= some = Some ring, else Little ring
    centroid: { bright: 1400, dark: 600 } // Hz
  };
  // (Test voice, 4096-point frames: studio-clean 25-26 dB, natural voices with
  // vibrato, 0.5-1 % jitter and 3-5 % shimmer 20-27 dB, breath noise 14 dB
  // under the voice ~21-23, 8 dB ~18.5, 3 dB ~16.5. Ring and brightness also
  // rise with breath noise, so they are only named for a voice that is not
  // breathy.)
  function words(s) {
    if (!s) return null;
    var B = BANDS, w = {};
    w.clear = s.cpp == null ? null : s.cpp >= B.cpp.clear ? 'Clear' : s.cpp >= B.cpp.airy ? 'A little airy' : 'Breathy';
    w.clearBand = s.cpp == null ? '' : s.cpp >= B.cpp.clear ? 'good' : s.cpp >= B.cpp.airy ? 'ok' : 'bad';
    w.closure = s.h1h2 == null ? null : s.h1h2 > B.h1h2.airy ? 'Soft' : s.h1h2 < B.h1h2.pressed ? 'Pressed' : 'Balanced';
    w.closureBand = s.h1h2 == null ? '' : w.closure === 'Balanced' ? 'good' : 'ok';
    var airy = s.cpp != null && s.cpp < B.cpp.airy;
    w.ring = s.ring == null || airy ? null : s.ring >= B.ring.strong ? 'Strong ring' : s.ring >= B.ring.some ? 'Some ring' : 'Little ring';
    w.ringBand = w.ring == null ? '' : s.ring >= B.ring.strong ? 'good' : s.ring >= B.ring.some ? 'ok' : 'bad';
    w.bright = s.centroid == null || airy ? null : s.centroid >= B.centroid.bright ? 'Bright' : s.centroid < B.centroid.dark ? 'Dark' : 'Warm';
    w.tip = s.cpp != null && s.cpp < B.cpp.airy ? 'Air is leaking through the tone. Hum on "ng", then open to "ah" and keep that buzz.' :
      s.h1h2 != null && s.h1h2 < B.h1h2.pressed ? 'The tone sounds squeezed. Sigh the note out: less push from the throat, more from the breath.' :
      w.ring && s.ring < B.ring.some ? 'The voice has little ring. Try a bright "nay" or "yeah" to find the buzz that carries over the band.' : '';
    return w;
  }

  return { tracker: tracker, tone: tone, summary: summary, words: words, BANDS: BANDS, _t: { fft: fft, jumpCost: jumpCost } };
});
