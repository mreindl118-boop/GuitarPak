/* Shared monophonic NSDF detector, extracted from the Tuner's McLeod-style
 * detector. Pure PCM analysis: no microphone, timer, speaker or score guesses. */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SLPitchDetector = api;
})(typeof window !== 'undefined' ? window : (typeof registerProcessor === 'function' ? globalThis : null), function () {
  'use strict';
  function finite(v, fallback) { return Number.isFinite(Number(v)) ? Number(v) : fallback; }
  // The NSDF core: every key maximum after the first zero crossing, with its
  // parabolic lag and clarity. detect() picks one; candidates() hands the
  // short list to a tracker (js/voice-dsp.js) that picks by continuity.
  function analyse(samples, sampleRate, options) {
    options = options || {};
    var rate = finite(sampleRate, 0), length = samples && samples.length;
    if (!length || length < 128 || rate < 1000) return null;
    var stride = Math.max(1, Math.floor(rate / 24000)), n = Math.min(4096, Math.floor(length / stride));
    if (n < 128) return null;
    var x = new Float32Array(n), mean = 0, rms = 0, i;
    for (i = 0; i < n; i++) {
      var value = Number(samples[i * stride]);
      if (!Number.isFinite(value)) return null;
      x[i] = value; mean += value;
    }
    mean /= n;
    for (i = 0; i < n; i++) { x[i] -= mean; rms += x[i] * x[i]; }
    rms = Math.sqrt(rms / n);
    if (rms < Math.max(0.00001, finite(options.noiseFloor, 0.008))) return null;
    rate /= stride;
    var minHz = Math.max(20, finite(options.minFrequency, 40));
    var maxHz = Math.min(rate / 3, finite(options.maxFrequency, 4000));
    var minLag = Math.max(2, Math.floor(rate / maxHz));
    var maxLag = Math.min(Math.floor(rate / minHz), Math.floor(n / 2));
    if (minLag >= maxLag) return null;
    // near (seconds; js/voice-notes.js): each lag is compared over the NEWEST part of the window only, `near` long or one
    // and a quarter of its own period, so a voice is heard within a period or two of its start. Without it: all of it.
    var width = n - maxLag, near = Math.round(finite(options.near, 0) * rate), from = 0, nsdf = new Float32Array(maxLag + 2), lag;
    for (lag = 2; lag <= maxLag; lag++) {
      var correlation = 0, energy = 0;
      if (near) { width = Math.min(n - lag, Math.max(near, Math.ceil(lag * 1.25))); from = n - lag - width; }
      for (i = from; i < from + width; i++) {
        var a = x[i], b = x[i + lag]; correlation += a * b; energy += a * a + b * b;
      }
      nsdf[lag] = energy > 0 ? 2 * correlation / energy : 0;
    }
    // Search the first physical period even outside the accepted range, then
    // reject it below. Starting only at minLag can misread an out-of-range
    // high note's second period as an in-range octave-down answer.
    var searchLo = 2, crossed = false;
    for (lag = 2; lag <= maxLag; lag++) {
      if (nsdf[lag] < 0) { searchLo = lag + 1; crossed = true; break; }
    }
    if (!crossed) return null;
    function peak(at) {
      var left = nsdf[at - 1], center = nsdf[at], right = nsdf[at + 1];
      var denom = left - 2 * center + right;
      var shift = denom ? Math.max(-0.5, Math.min(0.5, 0.5 * (left - right) / denom)) : 0;
      return { lag: at + shift, clarity: Math.min(1, center - 0.25 * (left - right) * shift) };
    }
    var peaks = [], best = 0;
    for (lag = searchLo + 1; lag < maxLag; lag++) {
      if (nsdf[lag] >= nsdf[lag - 1] && nsdf[lag] >= nsdf[lag + 1]) {
        var p = peak(lag); peaks.push(p); best = Math.max(best, p.clarity);
      }
    }
    return { peaks: peaks, best: best, rate: rate, rms: rms, minHz: minHz, maxHz: maxHz };
  }
  function toMidi(frequency, options) {
    var reference = Math.max(400, Math.min(480, finite(options && options.referenceA4, 440)));
    return 69 + 12 * Math.log(frequency / reference) / Math.LN2;
  }
  function detect(samples, sampleRate, options) {
    options = options || {};
    var a = analyse(samples, sampleRate, options);
    if (!a) return null;
    var peaks = a.peaks, best = a.best, rate = a.rate, rms = a.rms, minHz = a.minHz, maxHz = a.maxHz;
    if (!peaks.length || best < 0.5) return null;
    var chosen = peaks.filter(function (p) { return p.clarity >= best * 0.9; })[0];
    if (!chosen) return null;
    var frequency = rate / chosen.lag;
    if (frequency < minHz || frequency > maxHz) return null;
    // A stronger octave-down periodicity competing with a plausible first
    // peak is uncertain. Reject it rather than pulling toward a score target.
    var ambiguous = peaks.some(function (p) {
      return Math.abs(p.lag / chosen.lag - 2) < 0.04 && p.clarity > chosen.clarity + 0.012;
    });
    var midiFloat = toMidi(frequency, options);
    var midi = Math.round(midiFloat);
    return { frequency: frequency, freq: frequency, confidence: chosen.clarity, clarity: chosen.clarity,
      rms: rms, midiFloat: midiFloat, midi: midi, cents: (midiFloat - midi) * 100, ambiguous: ambiguous };
  }
  // candidates(samples, rate, options) -> {rms, best, list} | null (silence /
  // no period). list = up to `max` (default 4) in-range periods, highest
  // pitch first: {frequency, midiFloat, clarity, pick}; pick marks the one
  // detect()'s own rule would choose (the first peak within 90 % of the
  // best), so a tracker can prefer it over a sub-octave of equal strength.
  function candidates(samples, sampleRate, options) {
    options = options || {};
    var a = analyse(samples, sampleRate, options);
    if (!a) return null;
    var list = [], picked = false;
    a.peaks.forEach(function (p) {
      var f = a.rate / p.lag, pick = false;
      if (!picked && p.clarity >= a.best * 0.9) { picked = true; pick = true; }
      if (f < a.minHz || f > a.maxHz || p.clarity < 0.3) return;
      list.push({ frequency: f, midiFloat: toMidi(f, options), clarity: p.clarity, pick: pick });
    });
    var max = Math.max(1, options.max || 4);
    if (list.length > max) {
      var keep = list.slice().sort(function (x, y) { return (y.pick - x.pick) || (y.clarity - x.clarity); }).slice(0, max);
      list = list.filter(function (c) { return keep.indexOf(c) >= 0; });
    }
    return { rms: a.rms, best: a.best, list: list };
  }
  return { detect: detect, candidates: candidates };
});
