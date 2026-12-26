/* soundLAB Hear myself smoother (window.SLSidetone; also the worklet's global
 * and require() in Node). Pure: no DOM, no audio nodes.
 *
 * WHY (the owner, 2026-12-21: "why the mic is crackling with what my sidetone
 * hears, smooth that out"): Chrome feeds a MediaStreamAudioSourceNode through
 * a small FIFO between the capture clock and the output clock, with no drift
 * correction and no cushion. When the voice comes in on one device (the
 * UR24C, 44.1 kHz) and goes out on another (a monitor over HDMI, 48 kHz), or
 * the PC is busy, that FIFO runs dry now and then and Chrome plays a block of
 * EXACT ZEROS in its place: a hard gap = a click; many of them = crackle.
 *
 * WHAT: smoother() looks one block (LOOK samples) ahead. A run of ZMIN or more
 * exact zeros on every channel is a gap (live sound never holds digital zero
 * that long); it and PRE samples before it are marked bad. A bad stretch is
 * played as a LOOP of what was just heard: a whole number of voice periods,
 * read from the input just before the gap (periodAt: the page's pitch only
 * narrows the search, it is a few hops old and the voice may be sliding), or
 * 10 ms when nothing repeats; crossed in XF samples before the gap and crossed
 * back out after it, with a fade to silence after HIDE s (a real dropout, or
 * the input going digitally silent). The live sound itself is never changed:
 * the smoother only stands in where Chrome has nothing.
 *
 * smoother({sr, side}) -> {
 *   push(L, R|null, out)  one block in (any length), the same length out, LOOK late
 *   side('left'|'right'|'both'), period(samples|NaN) = the voice's period now
 *   stats() -> {holes, hideSec, peak, blocks}  (peak = max |input| since the last stats();
 *     holes = gaps of at most GAP_MAX cut into a sound, counted when they end)
 *   reset(), LOOK }
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SLSidetone = api;
})(typeof window !== 'undefined' ? window : (typeof registerProcessor === 'function' ? globalThis : null), function () {
  'use strict';

  var LOOK = 128;   // samples of lookahead (one render quantum)
  var ZMIN = 24;    // a run of exact zeros this long (all channels) = a gap Chrome filled with nothing
  var PRE = 16;     // samples before a gap that are not trusted either
  var XF = 64;      // crossfade into and out of a stand-in loop
  var XS = 32;      // crossfade at the loop's own seam
  var RING = 8192;  // history (a power of two)
  var GAP_MAX = 0.03;  // s: a run of zeros this short, cut into a live sound, is COUNTED as a gap
  var FLOOR = 0.001;   // ... when the sound just before it peaked above this (-60 dBFS)
  var M = RING - 1;
  var LIVE = 0, HIDE = 1, BACK = 2;

  function smoother(opts) {
    opts = opts || {};
    var sr = opts.sr > 0 ? opts.sr : 48000;
    var hideN = Math.round(sr * (opts.hide || 0.03)), fadeN = Math.round(sr * 0.02);
    var maxL = Math.min(Math.round(sr * 0.02), (RING - LOOK - XF) >> 2), defL = Math.round(sr * 0.01);
    var xin = new Float32Array(RING), bad = new Uint8Array(RING), xo = new Float32Array(RING);
    var ni = 0, zrun = 0, runLvl = 0, gapMax = Math.round(sr * GAP_MAX), mode = LIVE, plan = null, sideV = opts.side || 'both', per = NaN;
    var holes = 0, hidden = 0, peak = 0, blocks = 0;

    // the voice's period just before sample `end`, read from the input itself
    // (normalized autocorrelation over W samples): the page's pitch (per) only
    // narrows the search, since it is a few hops old and the voice may be
    // sliding. NaN = nothing repeats there (breath, noise, a gap in the window).
    var W = 256, rr = new Float32Array(maxL + 2);
    function periodAt(end) {
      var lo = Math.max(16, Math.floor(sr / 1100)), hi = Math.min(maxL, Math.ceil(sr / 60));
      if (per > 0) { lo = Math.max(lo, Math.floor(per * 0.45)); hi = Math.min(hi, Math.ceil(per * 2.1)); }
      if (lo >= hi || end - W - hi < 0) return NaN;
      var j, k, v;
      for (j = end - W - hi; j < end; j++) if (bad[j & M]) return NaN;
      var e0 = 0, eL = 0;
      for (k = 0; k < W; k++) { v = xin[(end - 1 - k) & M]; e0 += v * v; }
      if (e0 < 1e-6 * W) return NaN;
      for (k = 0; k < W; k++) { v = xin[(end - 1 - k - lo) & M]; eL += v * v; }
      var best = -1;
      for (var L = lo; L <= hi; L++) {
        if (L > lo) { v = xin[(end - W - L) & M]; eL += v * v; v = xin[(end - L) & M]; eL -= v * v; }
        var c = 0;
        for (k = 0; k < W; k++) c += xin[(end - 1 - k) & M] * xin[(end - 1 - k - L) & M];
        var r = eL > 0 ? c / Math.sqrt(e0 * eL) : 0;
        rr[L] = r;
        if (r > best) best = r;
      }
      if (best < 0.5) return NaN;
      // the shortest lag that is a peak close to the best (not twice the period)
      for (L = lo + 1; L < hi; L++) if (rr[L] >= best * 0.92 && rr[L] >= rr[L - 1] && rr[L] >= rr[L + 1]) return L;
      return NaN;
    }
    function loopLen(hs) {
      // a whole number of voice periods, at least 4 ms, so the loop joins in phase
      var p = periodAt(hs);
      if (!(p > 0)) p = per;
      if (p > 16 && p < maxL) { var k = Math.max(1, Math.ceil(sr * 0.004 / p)), L = Math.round(p * k); if (L <= maxL) return Math.max(L, XS + 8); }
      return defL;
    }
    // the stand-in for output position o, for a gap planned at p.hs with loop length p.L
    function conceal(o, p) {
      var L = p.L, q = o - p.hs;
      if (q < 0) return xo[(o - L) & M];
      var r = q % L, a = xo[(p.hs - L + r) & M];
      if (r >= L - XS) { var b = (r - (L - XS) + 1) / (XS + 1); a = (1 - b) * a + b * xo[(p.hs - 2 * L + r) & M]; }
      return a;
    }
    function gain(q) { return q < hideN ? 1 : q < hideN + fadeN ? 1 - (q - hideN) / fadeN : 0; }
    // the first bad sample in (o, o + XF], or -1
    function badAhead(o) {
      for (var j = o + 1; j <= o + XF; j++) if (bad[j & M]) return j;
      return -1;
    }
    function render(o) {
      var live = xin[o & M];
      if (bad[o & M]) {
        if (mode !== HIDE) {
          if (!plan || plan.hs > o || plan.he != null) plan = { hs: o, L: loopLen(o), he: null };
          mode = HIDE;
        }
        hidden++;
        return gain(o - plan.hs) * conceal(o, plan);
      }
      if (mode === HIDE) { mode = BACK; plan.he = o; }
      if (mode === BACK) {
        var w = (o - plan.he + 1) / (XF + 1);
        if (w < 1) return w * live + (1 - w) * gain(o - plan.hs) * conceal(o, plan);
        mode = LIVE; plan = null;
      }
      var h = badAhead(o);
      if (h >= 0) {
        if (!plan || plan.hs !== h) plan = { hs: h, L: loopLen(h), he: null };
        var v = 1 - (h - o) / (XF + 1);
        return (1 - v) * live + v * conceal(o, plan);
      }
      return live;
    }
    function push(L, R, out) {
      var n = L.length, s = sideV;
      blocks++;
      for (var k = 0; k < n; k++) {
        var l = L[k], r = R ? R[k] : l;
        var x = s === 'left' ? l : s === 'right' ? r : (R ? (l + r) * 0.5 : l);
        var ax = x < 0 ? -x : x;
        if (ax > peak) peak = ax;
        var i = ni++;
        xin[i & M] = x; bad[i & M] = 0;
        if (l === 0 && r === 0) {
          zrun++;
          if (zrun === ZMIN) {
            var z0 = i - ZMIN + 1, j, lv = 0;
            for (j = Math.max(0, z0 - PRE); j <= i; j++) bad[j & M] = 1;
            for (j = Math.max(0, z0 - 64); j < z0; j++) { var a = xin[j & M]; if (a < 0) a = -a; if (a > lv) lv = a; }
            runLvl = lv;
          } else if (zrun > ZMIN) bad[i & M] = 1;
        } else {
          // a gap is counted when it ends: short, and cut into a sound (digital
          // silence after a sound, or before any, is played over the same way but
          // is no dropout)
          if (zrun >= ZMIN && zrun <= gapMax && runLvl >= FLOOR) holes++;
          zrun = 0;
        }
        var o = i - LOOK, y = 0;
        if (o >= 0) { y = render(o); xo[o & M] = y; }
        out[k] = y;
      }
    }
    return {
      LOOK: LOOK,
      push: push,
      side: function (v) { if (v === 'left' || v === 'right' || v === 'both') sideV = v; },
      period: function (p) { per = p > 0 && isFinite(p) ? p : NaN; },
      stats: function () { var r = { holes: holes, hideSec: hidden / sr, peak: peak, blocks: blocks }; peak = 0; return r; },
      reset: function () { xin.fill(0); xo.fill(0); bad.fill(0); ni = 0; zrun = 0; mode = LIVE; plan = null; holes = 0; hidden = 0; peak = 0; blocks = 0; }
    };
  }

  return { smoother: smoother, LOOK: LOOK, ZMIN: ZMIN, XF: XF };
});
