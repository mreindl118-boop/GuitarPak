/* soundLAB Gear - BEAT PAD DSP (js/beatpad-dsp.js)
 *
 * Pure number work for the Beat Pad's sampler: no DOM, no App, no audio
 * context. Loaded three ways from the same file:
 *   - a <script> in gear.html            -> window.SLBeatDSP
 *   - new Worker('js/beatpad-dsp.js')    -> answers {id, cmd, ...} messages
 *   - require() in Node (tests)          -> module.exports
 *
 *   SLBeatDSP.stretch(chans, outLen, sr, opts?) -> [Float32Array]
 *       CLOCK SYNC: time-stretch without a pitch change. WSOLA (overlap-add
 *       with a waveform-similarity search) with TRANSIENT LOCK: every drum
 *       hit found by onsets() is copied 1:1 to its place on the new time
 *       line, only the sound between two hits is stretched. So a hit is never
 *       doubled or smeared and lands exactly where the tempo puts it.
 *   SLBeatDSP.onsets(mono, sr)        -> [sample index] of every hit
 *   SLBeatDSP.firstOnset(chans, sr)   -> sample index of the first hit
 *                                        (the automatic BEAT START)
 *   SLBeatDSP.peaks(chans, block)     -> {block, min, max} waveform overview
 *   SLBeatDSP.guessBars(seconds, bpm) -> {bars, bpm} | null: is this a loop?
 *   SLBeatDSP.stretchAsync(chans, outLen, sr) -> Promise, in a Worker when
 *                                        the browser gives one (page only)
 */
(function (factory) {
  var api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  if (typeof window !== 'undefined') {
    window.SLBeatDSP = api;
  } else if (typeof importScripts === 'function' && typeof self !== 'undefined') {
    // this file as its own Worker
    self.SLBeatDSP = api;
    self.onmessage = function (e) {
      var d = e.data || {};
      if (d.cmd !== 'stretch') return;
      var out;
      try { out = api.stretch(d.chans, d.outLen, d.sr, d.opts); }
      catch (err) { self.postMessage({ id: d.id, error: String(err && err.message || err) }); return; }
      self.postMessage({ id: d.id, chans: out }, out.map(function (c) { return c.buffer; }));
    };
  }
})(function () {
  'use strict';

  function mixMono(chans) {
    var n = chans[0].length, m = new Float32Array(n), c, i;
    if (chans.length === 1) { m.set(chans[0]); return m; }
    for (c = 0; c < chans.length; c++) {
      var x = chans[c];
      for (i = 0; i < n; i++) m[i] += x[i];
    }
    var g = 1 / chans.length;
    for (i = 0; i < n; i++) m[i] *= g;
    return m;
  }

  // ---- hits -------------------------------------------------------------

  // Every hit (transient) in a mono signal. Level per ~3 ms block in dB, with
  // the first difference mixed in so a hi-hat over a ringing kick still shows;
  // a hit = a rise of 6 dB over the loudest of the 12 ms before it, at least
  // 50 ms after the last one and not more than 38 dB under the loudest block.
  function onsets(mono, sr) {
    var n = mono.length, hop = Math.max(16, Math.round(sr * 0.0029));
    var frames = Math.floor(n / hop), out = [];
    if (frames < 2) return out;
    var L = new Float32Array(frames), f, i, top = -200;
    var prev = 0;
    for (f = 0; f < frames; f++) {
      var e = 0, d = 0, base = f * hop;
      for (i = 0; i < hop; i++) {
        var x = mono[base + i], dx = x - prev;
        e += x * x; d += dx * dx; prev = x;
      }
      var v = 10 * Math.log10(1e-10 + (e + 2 * d) / hop);
      L[f] = v;
      if (v > top) top = v;
    }
    if (top < -70) return out; // silence
    var floor = top - 38, minGap = Math.round(sr * 0.05 / hop), last = -minGap * 2;
    var nov = new Float32Array(frames);
    for (f = 0; f < frames; f++) {
      var before = -200;
      for (i = 1; i <= 4; i++) { var q = f - i < 0 ? -200 : L[f - i]; if (q > before) before = q; }
      if (before < floor - 12) before = floor - 12; // a rise out of silence counts from the floor
      nov[f] = L[f] > floor ? Math.max(0, L[f] - before) : 0;
    }
    for (f = 0; f < frames; f++) {
      if (nov[f] < 6) continue;
      var isPeak = true;
      for (i = 1; i <= 3; i++) {
        if (f + i < frames && nov[f + i] > nov[f]) { isPeak = false; break; }
        if (f - i >= 0 && nov[f - i] >= nov[f]) { isPeak = false; break; }
      }
      if (!isPeak || f - last < minGap) continue;
      last = f;
      out.push(refine(mono, sr, f * hop, hop));
    }
    return out;
  }

  // the foot of the attack near block start `at`: the first sample that
  // reaches a fifth of the attack's peak, walked back to where it left the
  // quiet (at most 2 ms) and half a millisecond more
  function refine(mono, sr, at, hop) {
    var n = mono.length, a = Math.max(0, at - 2 * hop), b = Math.min(n, at + 2 * hop), i, pk = 0;
    for (i = Math.max(0, at - hop); i < b; i++) { var v = Math.abs(mono[i]); if (v > pk) pk = v; }
    if (pk <= 0) return at;
    var hit = at;
    for (i = a; i < b; i++) if (Math.abs(mono[i]) >= pk * 0.2) { hit = i; break; }
    var back = Math.round(sr * 0.002), lim = Math.max(0, hit - back);
    i = hit;
    while (i > lim && Math.abs(mono[i - 1]) > pk * 0.02) i--;
    return Math.max(0, i - Math.round(sr * 0.0005));
  }

  // The automatic beat start: the first hit of the sound. A sound that begins
  // within 3 ms of the file start begins AT the file start (no attack is cut).
  function firstOnset(chans, sr) {
    if (!chans || !chans.length || !chans[0].length) return 0;
    var n = Math.min(chans[0].length, Math.round(sr * 30));
    var mono = mixMono(chans.map(function (c) { return c.subarray(0, n); }));
    var on = onsets(mono, sr), pos = -1, i, pk = 0;
    if (on.length) pos = on[0];
    else {
      for (i = 0; i < n; i++) { var v = Math.abs(mono[i]); if (v > pk) pk = v; }
      if (pk < 1e-4) return 0;
      for (i = 0; i < n; i++) if (Math.abs(mono[i]) >= pk * 0.05) { pos = i; break; }
      if (pos > 0) pos = Math.max(0, pos - Math.round(sr * 0.001));
    }
    if (pos < sr * 0.003) return 0;
    return pos;
  }

  // ---- clock sync: WSOLA with transient lock ------------------------------

  function stretch(chans, outLen, sr, opts) {
    var nch = chans.length, N = chans[0].length, M = Math.max(0, outLen | 0);
    var out = [], c, i, j;
    for (c = 0; c < nch; c++) out.push(new Float32Array(M));
    if (!N || !M) return out;
    var Hs = Math.max(32, Math.round(sr * 0.012)), W = Hs * 2, D = Hs;
    var ratio = M / N;
    if (Math.abs(ratio - 1) < 1e-5 || N < W * 3 || M < W * 2) {
      // nothing to stretch, or too short for it: the sound as it is
      for (c = 0; c < nch; c++) out[c].set(chans[c].subarray(0, Math.min(N, M)));
      return out;
    }
    var mono = mixMono(chans);
    var hits = (opts && opts.onsets) || onsets(mono, sr);
    var PRE = Math.round(Hs * 2.5), LEN = Hs * 2;

    // anchors: a hit at input a goes to output A. The start of the region is
    // one (it sits on the beat start marker); the end is the closing sentinel.
    var anc = [{ a: 0, A: 0 }];
    for (i = 0; i < hits.length; i++) {
      var p = hits[i], last = anc[anc.length - 1];
      if (p < PRE + Hs || p > N - Hs) continue;
      var A = Math.round(p * ratio);
      if (A - last.A < Hs || p - last.a < Hs || A > M - Hs) continue;
      anc.push({ a: p, A: A });
    }
    anc.push({ a: N, A: M });
    var na = anc.length - 1; // number of real anchors
    for (i = 0; i < na; i++) {
      var nextStart = i + 1 < na ? anc[i + 1].A - PRE : M;
      anc[i].end = Math.max(anc[i].A, Math.min(anc[i].A + LEN, nextStart)); // output end of the 1:1 zone
      anc[i].len = anc[i].end - anc[i].A;
      anc[i].out1 = nextStart;                                   // output end of the stretched part
      anc[i].in1 = i + 1 < na ? anc[i + 1].a - PRE : N;          // input end of it
      anc[i].hi = (i + 1 < na ? anc[i + 1].a - Math.round(Hs / 4) : N) - W; // never reach into the next hit
    }

    // search signal: the mono mix, decimated; prefix sums of its squares
    var q = sr >= 32000 ? 4 : 2, Nd = Math.floor(N / q), md = new Float32Array(Nd);
    for (i = 0; i < Nd; i++) {
      var s = 0, b = i * q;
      for (j = 0; j < q; j++) s += mono[b + j];
      md[i] = s / q;
    }
    var sq = new Float64Array(Nd + 1);
    for (i = 0; i < Nd; i++) sq[i + 1] = sq[i] + md[i] * md[i];
    var nd = Math.floor(Hs / q);

    function clampPos(v, lo, hi) {
      if (hi < lo) { var mid = Math.round((lo + hi) / 2); lo = hi = mid; }
      v = Math.round(v);
      if (v < lo) v = lo;
      if (v > hi) v = hi;
      if (v > N - W) v = N - W;
      if (v < 0) v = 0;
      return v;
    }

    // the frame start near `nominal` whose first half continues the sound at
    // `tp` (where the last frame would go on by itself) best
    function best(tp, nominal, lo, hi) {
      var cLo = Math.max(lo, Math.round(nominal) - D), cHi = Math.min(hi, Math.round(nominal) + D);
      if (cHi > N - W) cHi = N - W;
      if (cLo < 0) cLo = 0;
      if (cHi <= cLo) return clampPos(nominal, lo, hi);
      if (tp >= cLo && tp <= cHi) return tp; // going straight on is allowed: nothing matches better
      if (tp < 0 || tp + Hs > N) return clampPos(nominal, cLo, cHi);
      var td = Math.floor(tp / q), phase = tp - td * q;
      if (td + nd > Nd) return clampPos(nominal, cLo, cHi);
      var et = sq[td + nd] - sq[td];
      if (et < 1e-9) return clampPos(nominal, cLo, cHi); // silence: any place is as good
      var c0 = Math.ceil((cLo - phase) / q), c1 = Math.floor((cHi - phase) / q), cd, k2;
      if (c0 < 0) c0 = 0;
      if (c1 + nd > Nd) c1 = Nd - nd;
      if (c1 < c0) return clampPos(nominal, cLo, cHi);
      var bestC = c0, bestS = -Infinity;
      for (cd = c0; cd <= c1; cd++) {
        var acc = 0;
        for (k2 = 0; k2 < nd; k2++) acc += md[td + k2] * md[cd + k2];
        var sc = acc / Math.sqrt((sq[cd + nd] - sq[cd]) + 1e-9);
        if (sc > bestS) { bestS = sc; bestC = cd; }
      }
      // fine: every sample around the coarse answer, on the full-rate signal
      var centre = bestC * q + phase, f0 = Math.max(cLo, centre - q), f1 = Math.min(cHi, centre + q), pos, bestP = clampPos(centre, cLo, cHi);
      bestS = -Infinity;
      for (pos = f0; pos <= f1; pos++) {
        var a2 = 0, e2 = 0;
        for (k2 = 0; k2 < Hs; k2 += 2) { var y = mono[pos + k2]; a2 += mono[tp + k2] * y; e2 += y * y; }
        var s2 = a2 / Math.sqrt(e2 + 1e-9);
        if (s2 > bestS) { bestS = s2; bestP = pos; }
      }
      return bestP;
    }

    var win = new Float32Array(W);
    for (j = 0; j < W; j++) win[j] = 0.5 - 0.5 * Math.cos(2 * Math.PI * (j + 0.5) / W);
    var wsum = new Float32Array(M);
    var ai = 0, prevPos = -1, o, pos;
    for (o = 0; o < M; o += Hs) {
      while (ai + 1 < na && o >= anc[ai + 1].A - PRE) ai++;
      var an = anc[ai];
      if (o < an.end || prevPos < 0) {
        pos = clampPos(an.a + (o - an.A), 0, N - W); // inside a hit's zone: 1:1
      } else {
        var in0 = an.a + an.len, out0 = an.end;
        var span = an.out1 - out0;
        var nominal = span > 0 ? in0 + (o - out0) * (an.in1 - in0) / span : in0;
        var lo = an.a + Math.min(an.len, Hs);
        pos = best(prevPos + Hs, nominal, lo, an.hi);
      }
      var lim = Math.min(W, M - o);
      for (c = 0; c < nch; c++) {
        var src = chans[c], dst = out[c];
        for (j = 0; j < lim; j++) dst[o + j] += src[pos + j] * win[j];
      }
      for (j = 0; j < lim; j++) wsum[o + j] += win[j];
      prevPos = pos;
    }
    for (c = 0; c < nch; c++) {
      var dd = out[c];
      for (i = 0; i < M; i++) { var w = wsum[i]; if (w > 1e-4 && (w < 0.999 || w > 1.001)) dd[i] /= w; }
    }
    return out;
  }

  // ---- waveform overview --------------------------------------------------

  function peaks(chans, block) {
    var n = chans[0].length;
    block = Math.max(16, block | 0);
    var nb = Math.ceil(n / block), mn = new Float32Array(nb), mx = new Float32Array(nb), b, i, c;
    for (b = 0; b < nb; b++) {
      var lo = 1, hi = -1, end = Math.min(n, (b + 1) * block);
      for (c = 0; c < chans.length; c++) {
        var x = chans[c];
        for (i = b * block; i < end; i++) { var v = x[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
      }
      mn[b] = lo > hi ? 0 : lo; mx[b] = lo > hi ? 0 : hi;
    }
    return { block: block, min: mn, max: mx };
  }

  // Is a sound of this length a loop? 1, 2, 4 or 8 bars (beats per bar given)
  // whose tempo lands between 62 and 190, the one nearest to the app tempo.
  function guessBars(seconds, bpm, beatsPerBar) {
    if (!(seconds > 0.9)) return null;
    var bpb = beatsPerBar > 0 ? beatsPerBar : 4, hint = bpm > 0 ? bpm : 120, bestFit = null;
    [1, 2, 4, 8].forEach(function (bars) {
      var t = bars * bpb * 60 / seconds;
      if (t < 62 || t > 190) return;
      var off = Math.abs(Math.log(t / hint));
      if (!bestFit || off < bestFit.off) bestFit = { bars: bars, bpm: t, off: off };
    });
    return bestFit ? { bars: bestFit.bars, bpm: bestFit.bpm } : null;
  }

  // ---- off the main thread (page only) -------------------------------------

  var worker = null, workerBad = false, jobs = {}, jobId = 0;
  function getWorker() {
    if (worker || workerBad) return worker;
    try {
      worker = new Worker('js/beatpad-dsp.js');
      worker.onmessage = function (e) {
        var d = e.data || {}, job = jobs[d.id];
        if (!job) return;
        delete jobs[d.id];
        if (d.error) job.reject(new Error(d.error)); else job.resolve(d.chans);
      };
      worker.onerror = function () {
        // no worker here (file://, a blocked script): do the work on the page
        workerBad = true; worker = null;
        var pending = jobs; jobs = {};
        Object.keys(pending).forEach(function (id) { pending[id].retry(); });
      };
    } catch (err) { workerBad = true; worker = null; }
    return worker;
  }
  function stretchAsync(chans, outLen, sr, opts) {
    return new Promise(function (resolve, reject) {
      function local() {
        // a breath first, so a tap that started this is painted before the work
        setTimeout(function () {
          try { resolve(stretch(chans, outLen, sr, opts)); } catch (err) { reject(err); }
        }, 0);
      }
      var w = typeof Worker === 'function' ? getWorker() : null;
      if (!w) { local(); return; }
      var id = ++jobId, copies = chans.map(function (c) { return new Float32Array(c); });
      jobs[id] = { resolve: resolve, reject: reject, retry: local };
      try { w.postMessage({ id: id, cmd: 'stretch', chans: copies, outLen: outLen, sr: sr, opts: opts || null }, copies.map(function (c) { return c.buffer; })); }
      catch (err) { delete jobs[id]; local(); }
    });
  }

  return {
    stretch: stretch,
    stretchAsync: stretchAsync,
    onsets: onsets,
    firstOnset: firstOnset,
    peaks: peaks,
    guessBars: guessBars,
    mixMono: mixMono
  };
});
