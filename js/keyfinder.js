/* soundLAB (from Key Lights) - find the musical key of a piece of audio (pure DSP, no DOM).
 *
 * How it works, in plain steps:
 *   1. Cut the sound into overlapping slices of about 0.74 s.
 *   2. For each slice, find the strongest pitches (spectrum peaks).
 *   3. Work out how far the recording is tuned from A = 440 Hz and correct it.
 *   4. Add every pitch into one of twelve "note buckets" (C, C sharp, ... B).
 *   5. Compare the twelve buckets with the known fingerprint of each of the
 *      24 major and minor keys. The best match wins.
 *
 * The fingerprints are published key profiles: Krumhansl & Kessler (1982),
 * Temperley (MIREX 2005 revision) and Shaath (KeyFinder, 2011). Their match
 * scores are averaged.
 *
 * Browser: window.KLKeyFinder.  Node: module.exports.
 */
(function () {
  'use strict';

  var TARGET_SR = 11025;   // analysis sample rate
  var N = 8192;            // slice length (0.74 s at 11025 Hz, 1.35 Hz per bin)
  var HOP = 2048;          // step between slices
  var FMIN = 80;           // lowest pitch used (about E2; below that it is mostly kick drum)
  var FMAX = 2100;         // highest pitch used (about C7)
  var MAX_PEAKS = 48;      // strongest peaks kept per slice
  var HARMONICS = 1;       // 1 = every peak counts for its own note only (tested best; >1 also credits lower notes)
  var HARMONIC_DECAY = 0.6;
  // Measured on real instrument notes (piano, guitars, bass, organ, pad): a note
  // leaks about 0.27 of its strength onto the note a fifth above (its 3rd
  // overtone). A small part of that is taken back out; removing more did not
  // help on the test songs.
  var OVERTONE_FIFTH = 0.1, OVERTONE_THIRD = 0;
  var SET_WEIGHT = 0.6;    // how much "the notes fit the key's seven notes" counts next to the fingerprint match
  var MAJOR_STEPS = [0, 2, 4, 5, 7, 9, 11], MINOR_STEPS = [0, 2, 3, 5, 7, 8, 10];

  var PROFILES = {
    krumhansl: {
      major: [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88],
      minor: [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]
    },
    temperley: {
      major: [5.0, 2.0, 3.5, 2.0, 4.5, 4.0, 2.0, 4.5, 2.0, 3.5, 1.5, 4.0],
      minor: [5.0, 2.0, 3.5, 4.5, 2.0, 4.0, 2.0, 4.5, 3.5, 2.0, 1.5, 4.0]
    },
    shaath: {
      major: [6.6, 2.0, 3.5, 2.3, 4.6, 4.0, 2.5, 5.2, 2.4, 3.7, 2.3, 3.4],
      minor: [6.5, 2.7, 3.5, 5.4, 2.6, 3.5, 2.5, 5.2, 4.0, 2.7, 4.3, 3.2]
    }
  };

  // ---- FFT (iterative radix-2, tables cached per size) ----
  var fftTables = {};
  function tables(n) {
    if (fftTables[n]) return fftTables[n];
    var rev = new Uint32Array(n), bits = Math.round(Math.log(n) / Math.LN2), i, j;
    for (i = 0; i < n; i++) {
      var r = 0;
      for (j = 0; j < bits; j++) if (i & (1 << j)) r |= 1 << (bits - 1 - j);
      rev[i] = r;
    }
    var cos = new Float64Array(n / 2), sin = new Float64Array(n / 2);
    for (i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = Math.sin(2 * Math.PI * i / n); }
    var win = new Float64Array(n);
    for (i = 0; i < n; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1));
    return (fftTables[n] = { rev: rev, cos: cos, sin: sin, win: win });
  }
  // in-place complex FFT; re and im are Float64Array of length n (power of 2)
  function fft(re, im) {
    var n = re.length, t = tables(n), rev = t.rev, i, j, k, tr, ti;
    for (i = 0; i < n; i++) {
      j = rev[i];
      if (j > i) { tr = re[i]; re[i] = re[j]; re[j] = tr; ti = im[i]; im[i] = im[j]; im[j] = ti; }
    }
    for (var size = 2; size <= n; size <<= 1) {
      var half = size >> 1, step = n / size;
      for (i = 0; i < n; i += size) {
        for (j = i, k = 0; j < i + half; j++, k += step) {
          var wr = t.cos[k], wi = -t.sin[k];
          tr = re[j + half] * wr - im[j + half] * wi;
          ti = re[j + half] * wi + im[j + half] * wr;
          re[j + half] = re[j] - tr; im[j + half] = im[j] - ti;
          re[j] += tr; im[j] += ti;
        }
      }
    }
  }

  // ---- bring any sample rate down near TARGET_SR (low-pass, then keep every n-th) ----
  function decimate(x, sr) {
    var factor = Math.floor(sr / TARGET_SR);
    if (factor < 2) return { samples: x, sampleRate: sr };
    var taps = 16 * factor + 1, mid = (taps - 1) / 2, fc = 0.45 / factor, h = new Float64Array(taps), sum = 0, i;
    for (i = 0; i < taps; i++) {
      var m = i - mid, s = m === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * m) / (Math.PI * m);
      h[i] = s * (0.54 - 0.46 * Math.cos(2 * Math.PI * i / (taps - 1)));
      sum += h[i];
    }
    for (i = 0; i < taps; i++) h[i] /= sum;
    var outLen = Math.floor(x.length / factor), out = new Float32Array(outLen);
    for (var o = 0; o < outLen; o++) {
      var c = o * factor, acc = 0;
      for (i = 0; i < taps; i++) {
        var idx = c + i - mid;
        if (idx >= 0 && idx < x.length) acc += x[idx] * h[i];
      }
      out[o] = acc;
    }
    return { samples: out, sampleRate: sr / factor };
  }

  // ---- step 2: spectrum peaks of every slice ----
  function peaksOf(x, sr, opts) {
    var t = tables(N), re = new Float64Array(N), im = new Float64Array(N), mag = new Float64Array(N / 2);
    var fmin = opts && opts.fmin ? opts.fmin : FMIN;
    var kMin = Math.max(2, Math.floor(fmin * N / sr)), kMax = Math.min(N / 2 - 2, Math.ceil(FMAX * N / sr));
    var frames = [], i, k;
    if (x.length < N) {                    // very short clip: pad with silence
      var padded = new Float32Array(N); padded.set(x); x = padded;
    }
    for (var start = 0; start + N <= x.length; start += HOP) {
      var energy = 0;
      for (i = 0; i < N; i++) { var v = x[start + i]; re[i] = v * t.win[i]; im[i] = 0; energy += v * v; }
      if (energy / N < 1e-9) continue;     // silence
      fft(re, im);
      var top = 0;
      for (k = kMin - 1; k <= kMax + 1; k++) { mag[k] = Math.sqrt(re[k] * re[k] + im[k] * im[k]); if (mag[k] > top) top = mag[k]; }
      if (top <= 0) continue;
      var floor = top * 0.01, found = [];  // ignore anything 40 dB under the loudest peak
      for (k = kMin; k <= kMax; k++) {
        if (mag[k] > floor && mag[k] > mag[k - 1] && mag[k] >= mag[k + 1]) {
          // parabolic fit through the three bins (log magnitudes) for a finer frequency
          var a = Math.log(mag[k - 1] + 1e-12), b = Math.log(mag[k]), c = Math.log(mag[k + 1] + 1e-12);
          var denom = a - 2 * b + c, shift = denom === 0 ? 0 : 0.5 * (a - c) / denom;
          if (shift > 0.5) shift = 0.5; else if (shift < -0.5) shift = -0.5;
          found.push({ f: (k + shift) * sr / N, a: Math.exp(b - 0.25 * (a - c) * shift) });
        }
      }
      if (found.length > MAX_PEAKS) { found.sort(function (p, q) { return q.a - p.a; }); found.length = MAX_PEAKS; }
      if (found.length) frames.push({ peaks: found, energy: energy / N });
    }
    return frames;
  }

  // ---- step 3: tuning offset in semitones (-0.5 .. 0.5) from the peak positions ----
  function tuningOf(frames) {
    var sx = 0, sy = 0;
    for (var i = 0; i < frames.length; i++) {
      var ps = frames[i].peaks;
      for (var j = 0; j < ps.length; j++) {
        var p = 12 * Math.log(ps[j].f / 440) / Math.LN2, d = p - Math.round(p);
        sx += ps[j].a * Math.cos(2 * Math.PI * d); sy += ps[j].a * Math.sin(2 * Math.PI * d);
      }
    }
    if (sx === 0 && sy === 0) return 0;
    return Math.atan2(sy, sx) / (2 * Math.PI);
  }

  // weight by register: the middle of the keyboard counts most, deep bass
  // thumps and very high overtones count less
  function registerWeight(f) {
    var oct = Math.log(f / 330) / Math.LN2;
    return Math.exp(-0.5 * (oct / 1.7) * (oct / 1.7));
  }

  // ---- step 4: the twelve note buckets ----
  function chromaOf(frames, tuning, opts) {
    var HARM = opts && opts.harmonics ? opts.harmonics : HARMONICS, POW = opts && opts.power ? opts.power : 1;
    var FIFTH = opts && typeof opts.fifth === 'number' ? opts.fifth : OVERTONE_FIFTH;
    var THIRD = opts && typeof opts.third === 'number' ? opts.third : OVERTONE_THIRD;
    var total = new Float64Array(12), frame = new Float64Array(12), clean = new Float64Array(12), used = 0;
    for (var i = 0; i < frames.length; i++) {
      var ps = frames[i].peaks, sum = 0, j, h;
      for (j = 0; j < 12; j++) frame[j] = 0;
      for (j = 0; j < ps.length; j++) {
        for (h = 1; h <= HARM; h++) {
          var f = ps[j].f / h;
          if (f < 55) break;
          var p = 69 + 12 * Math.log(f / 440) / Math.LN2 - tuning, near = Math.round(p), d = p - near;
          var w = Math.cos(Math.PI * d); w *= w;
          var pc = ((near % 12) + 12) % 12;
          frame[pc] += Math.pow(ps[j].a, POW) * registerWeight(f) * w * Math.pow(HARMONIC_DECAY, h - 1);
        }
      }
      // overtone clean-up: a played note also rings a fifth above (3rd overtone)
      // and a major third above (5th overtone). Take that expected share back out.
      if (FIFTH > 0 || THIRD > 0) {
        for (j = 0; j < 12; j++) {
          var v = frame[j] - FIFTH * frame[(j + 5) % 12] - THIRD * frame[(j + 8) % 12];
          clean[j] = v > 0 ? v : 0;
        }
        for (j = 0; j < 12; j++) frame[j] = clean[j];
      }
      for (j = 0; j < 12; j++) sum += frame[j];
      if (sum <= 0) continue;
      // loud slices count a little more than quiet ones, but no slice dominates
      var gain = Math.sqrt(sum) / sum;
      for (j = 0; j < 12; j++) total[j] += frame[j] * gain;
      used++;
    }
    var max = 0, out = [], k;
    for (k = 0; k < 12; k++) if (total[k] > max) max = total[k];
    for (k = 0; k < 12; k++) out.push(max > 0 ? total[k] / max : 0);
    return { chroma: out, frames: used };
  }

  function pearson(a, b) {
    var n = a.length, ma = 0, mb = 0, i;
    for (i = 0; i < n; i++) { ma += a[i]; mb += b[i]; }
    ma /= n; mb /= n;
    var num = 0, da = 0, db = 0;
    for (i = 0; i < n; i++) { var x = a[i] - ma, y = b[i] - mb; num += x * y; da += x * x; db += y * y; }
    return da > 0 && db > 0 ? num / Math.sqrt(da * db) : 0;
  }

  // ---- step 5: score all 24 keys ----
  // chroma: 12 numbers, index 0 = C. Returns keys sorted best first:
  // [{ pc, mode, score }] where score is -1..1 (1 = perfect fit).
  function rankKeys(chroma, opts) {
    var out = [], names = (opts && opts.profiles) || Object.keys(PROFILES);
    var setWeight = opts && typeof opts.setWeight === 'number' ? opts.setWeight : SET_WEIGHT;
    var sum = 0, i;
    for (i = 0; i < 12; i++) sum += chroma[i];
    for (var pc = 0; pc < 12; pc++) {
      ['major', 'minor'].forEach(function (mode) {
        var total = 0;
        names.forEach(function (name) {
          var prof = PROFILES[name][mode], rotated = [];
          for (var i = 0; i < 12; i++) rotated.push(prof[((i - pc) % 12 + 12) % 12]);
          total += pearson(chroma, rotated);
        });
        // how much of the sound sits on the key's own seven notes (-1 .. 1)
        var steps = mode === 'minor' ? MINOR_STEPS : MAJOR_STEPS, inside = 0;
        for (var s = 0; s < 7; s++) inside += chroma[(pc + steps[s]) % 12];
        var fit = sum > 0 ? 2 * inside / sum - 1 : 0, corr = total / names.length;
        out.push({ pc: pc, mode: mode, score: (1 - setWeight) * corr + setWeight * fit, corr: corr, fit: fit });
      });
    }
    out.sort(function (a, b) { return b.score - a.score; });
    return out;
  }

  function related(a, b) {
    if (a.pc === b.pc) return true;                                   // same home note
    var d = ((b.pc - a.pc) % 12 + 12) % 12;
    if (a.mode !== b.mode) return a.mode === 'minor' ? d === 3 : d === 9; // same seven notes
    return d === 7 || d === 5;                                        // one note apart
  }

  // The whole thing. samples: Float32Array (mono), sampleRate in Hz.
  // Returns { ok, best: {pc, mode, score}, ranked: [...24], chroma: [12],
  //           tuningCents, margin, clearMargin, frames, seconds }
  function analyze(samples, sampleRate, opts) {
    if (!samples || !samples.length || !(sampleRate > 0)) return { ok: false, reason: 'no audio' };
    var d = decimate(samples, sampleRate), frames = peaksOf(d.samples, d.sampleRate, opts);
    if (frames.length < 2) return { ok: false, reason: 'too quiet or too short' };
    var tuning = tuningOf(frames), c = chromaOf(frames, tuning, opts);
    if (!c.frames) return { ok: false, reason: 'no pitched sound' };
    var ranked = rankKeys(c.chroma, opts), best = ranked[0], other = null;
    for (var i = 1; i < ranked.length; i++) if (!related(best, ranked[i])) { other = ranked[i]; break; }
    return {
      ok: true, best: best, ranked: ranked, chroma: c.chroma, tuningCents: Math.round(tuning * 100),
      margin: best.score - ranked[1].score,                 // to the runner-up
      clearMargin: other ? best.score - other.score : 1,    // to the best key that is NOT a close relative
      frames: c.frames, seconds: d.samples.length / d.sampleRate
    };
  }

  // Browser only: compressed audio bytes (MP3, AAC, WAV...) -> mono samples.
  function decode(arrayBuffer) {
    var Ctx = (typeof window !== 'undefined') && (window.OfflineAudioContext || window.webkitOfflineAudioContext);
    if (!Ctx) return Promise.reject(new Error('This browser cannot decode audio.'));
    var ctx;
    try { ctx = new Ctx(1, 2, TARGET_SR); } catch (e) { ctx = new Ctx(1, 2, 44100); }
    return new Promise(function (resolve, reject) {
      var done = function (buf) {
        var n = buf.length, mono = new Float32Array(n), chans = buf.numberOfChannels;
        for (var c = 0; c < chans; c++) {
          var data = buf.getChannelData(c);
          for (var i = 0; i < n; i++) mono[i] += data[i] / chans;
        }
        resolve({ samples: mono, sampleRate: buf.sampleRate });
      };
      var p = ctx.decodeAudioData(arrayBuffer, done, function (e) { reject(e || new Error('Could not decode the audio.')); });
      if (p && typeof p.catch === 'function') p.catch(function () { /* reported through the callback */ });
    });
  }

  function analyzeEncoded(arrayBuffer) {
    return decode(arrayBuffer).then(function (a) { return analyze(a.samples, a.sampleRate); });
  }

  var api = {
    TARGET_SR: TARGET_SR, PROFILES: PROFILES, fft: fft, decimate: decimate, peaksOf: peaksOf, tuningOf: tuningOf,
    chromaOf: chromaOf, rankKeys: rankKeys, related: related, analyze: analyze, decode: decode, analyzeEncoded: analyzeEncoded
  };
  if (typeof window !== 'undefined') window.KLKeyFinder = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
