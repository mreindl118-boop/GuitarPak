/* soundLAB voice tune (window.SLVoiceTune) — AUTO-TUNE for the Voice page.
 * Pure: no DOM, no audio graph. The same code runs in three places:
 *   - Node (tests/voice-tune.test.js),
 *   - the page (a take tuned after the fact: render()),
 *   - the AudioWorklet js/voice-tune-worklet.js (Hear myself, tuned live).
 *
 * WHAT IT DOES. Every pitch frame is snapped to the nearest allowed note (the
 * context bar's key, or all 12), with a little hysteresis so a note between
 * two allowed notes does not flip back and forth. The correction (target -
 * sung, in semitones) is scaled by AMOUNT and eased in with RETUNE SPEED, the
 * time it takes to reach the note (0 ms = instant, the "robot" sound; 50 ms
 * tight pop; 150 ms+ natural). KEEP VIBRATO corrects the centre of the note
 * and leaves the wobble around it alone. Breaths and consonants (no pitch)
 * pass through untouched.
 *
 * HOW IT SHIFTS. A pitch-synchronous delay-line shifter: the output reads the
 * input at speed r = 2^(correction/12) from a short delay line; when the delay
 * leaves its band the read head jumps by whole periods of the voice (so the
 * waveform lines up) with a one-period crossfade. Corrections are small (a
 * fraction of a semitone), so the formant shift that comes with it is under
 * 6 %. Live (opts.live, 2.8.9) the read head stays as close behind the voice as
 * it can: 0 to 1.25 periods (0-8 ms at 150 Hz), and it goes back to the front
 * in every quiet moment. A take is rendered with a fixed middle delay instead.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SLVoiceTune = api;
})(typeof window !== 'undefined' ? window : (typeof registerProcessor === 'function' ? globalThis : null), function () {
  'use strict';

  var HYST = 0.15;     // semitones past the half-way point before the target note changes
  var VIB_JUMP = 0.8;  // the sung pitch this far from the centre = a new note, not vibrato
  var RELEASE = 0.03;  // s: the correction fades out over this when the pitch stops

  function mod12(n) { return ((n % 12) + 12) % 12; }

  // allowed(root, steps) -> 12 booleans by pitch class; no steps = all 12
  function allowed(root, steps) {
    var m = [], i;
    for (i = 0; i < 12; i++) m.push(!steps);
    if (steps) steps.forEach(function (s) { m[mod12(root + s)] = true; });
    if (!m.some(Boolean)) for (i = 0; i < 12; i++) m[i] = true;
    return m;
  }

  // the nearest allowed note to `midi` (float), staying on `prev` until the
  // pitch is HYST past the half-way point to another note
  function snap(midi, mask, prev) {
    if (!isFinite(midi)) return prev == null ? NaN : prev;
    var best = NaN, bd = Infinity;
    for (var n = Math.floor(midi) - 6; n <= Math.ceil(midi) + 6; n++) {
      if (!mask[mod12(n)]) continue;
      var d = Math.abs(midi - n);
      if (d < bd) { bd = d; best = n; }
    }
    if (prev != null && isFinite(prev) && mask[mod12(prev)] && Math.abs(midi - prev) <= bd + 2 * HYST) return prev;
    return best;
  }

  // a key timeline [{t, mask}] in time order (a take with a key change inside it)
  function cleanKeys(keys) {
    if (!Array.isArray(keys)) return null;
    var out = keys.filter(function (k) { return k && isFinite(k.t) && Array.isArray(k.mask) && k.mask.length === 12 && k.mask.some(Boolean); });
    out.sort(function (a, b) { return a.t - b.t; });
    return out.length ? out : null;
  }
  function clampOpts(o) {
    o = o || {};
    return {
      mask: o.mask || allowed(0, null),
      keys: cleanKeys(o.keys),                                    // plan() only: the key at each time
      speed: Math.max(0, Math.min(1000, +o.speed || 0)),         // ms
      amount: o.amount == null ? 1 : Math.max(0, Math.min(1, +o.amount)),
      keepVibrato: o.keepVibrato !== false,
      vibTau: o.vibTau || 0.09                                    // s, live centre follower
    };
  }

  /* planner(opts) -> {step(midi | NaN, dt) -> {corr (semitones), target}, reset}
   * Live use: one call per pitch frame, in time order. */
  function planner(opts) {
    var o = clampOpts(opts), corr = 0, target = null, centre = NaN;
    return {
      step: function (midi, dt) {
        dt = Math.max(0, +dt || 0);
        if (!isFinite(midi)) {
          centre = NaN;
          corr *= RELEASE > 0 ? Math.exp(-dt / RELEASE) : 0;
          return { corr: corr, target: NaN };
        }
        if (!isFinite(centre) || Math.abs(midi - centre) > VIB_JUMP) centre = midi;
        else centre += (midi - centre) * (1 - Math.exp(-dt / o.vibTau));
        target = snap(midi, o.mask, target);
        var base = o.keepVibrato && Math.abs(centre - target) < 0.5 ? centre : midi;
        var want = (target - base) * o.amount;
        if (o.speed <= 0) corr = want;
        else corr += (want - corr) * (1 - Math.exp(-dt / (o.speed / 1000 / 3)));
        return { corr: corr, target: target };
      },
      reset: function () { corr = 0; target = null; centre = NaN; },
      set: function (opts2) { o = clampOpts(opts2); }
    };
  }

  // centred moving average over w seconds of the voiced frames
  function centred(ts, xs, w) {
    var out = new Array(xs.length), j0 = 0, j1 = 0, s = 0, n = 0;
    for (var i = 0; i < xs.length; i++) {
      while (j1 < xs.length && ts[j1] <= ts[i] + w / 2) { if (isFinite(xs[j1])) { s += xs[j1]; n++; } j1++; }
      while (ts[j0] < ts[i] - w / 2) { if (isFinite(xs[j0])) { s -= xs[j0]; n--; } j0++; }
      out[i] = n ? s / n : NaN;
    }
    return out;
  }

  /* plan(frames, opts) -> [{t, corr, target}] for a whole take (no lag: the
   * vibrato centre is a centred average, which only a recording allows).
   * frames: [{t (s), midi (float | NaN)}] in time order.
   * opts.keys = [{t, mask}]: a take with a key change inside it is tuned to
   * the key of each moment (the first one holds from the start); else opts.mask. */
  function plan(frames, opts) {
    var o = clampOpts(opts), ts = [], xs = [], i, ki = 0, mask = o.keys ? o.keys[0].mask : o.mask;
    frames = (frames || []).filter(function (f) { return f && isFinite(f.t); });
    for (i = 0; i < frames.length; i++) { ts.push(frames[i].t); xs.push(isFinite(frames[i].midi) ? frames[i].midi : NaN); }
    var cen = centred(ts, xs, 0.22), out = [], corr = 0, target = null, lastT = ts.length ? ts[0] : 0;
    for (i = 0; i < frames.length; i++) {
      var dt = Math.max(0, ts[i] - lastT), m = xs[i];
      lastT = ts[i];
      if (!isFinite(m)) {
        corr *= Math.exp(-dt / RELEASE);
        target = null;
        out.push({ t: ts[i], corr: corr, target: NaN });
        continue;
      }
      if (o.keys) {
        var was = ki;
        while (ki + 1 < o.keys.length && o.keys[ki + 1].t <= ts[i]) ki++;
        if (ki !== was) { mask = o.keys[ki].mask; target = null; }   // a key change: pick the new key's note
      }
      target = snap(m, mask, target);
      var c = cen[i], base = o.keepVibrato && isFinite(c) && Math.abs(c - m) <= VIB_JUMP && Math.abs(c - target) < 0.5 ? c : m;
      var want = (target - base) * o.amount;
      if (o.speed <= 0) corr = want;
      else corr += (want - corr) * (1 - Math.exp(-dt / (o.speed / 1000 / 3)));
      out.push({ t: ts[i], corr: corr, target: target });
    }
    return out;
  }

  /* shifter(sampleRate, {live}) -> {process(x, y, r0, r1, period), latency()}
   *   x, y: Float32Arrays of equal length (y may be x for in place? no: separate)
   *   r0 -> r1: the read speed ramps linearly across the block
   *   period: the voice's period in samples (NaN / 0 = keep the last one)
   */
  var QUIET = 0.003;   // a block under this peak hides the head's way back to the front (live)
  function shifter(sr, opts) {
    var live = !!(opts && opts.live);
    var N = 1;
    while (N < sr * 0.25) N *= 2; // 250 ms of history, a power of 2
    var buf = new Float32Array(N), mask = N - 1;
    var w = 0, P = sr / 200, Pmin = sr / 1100, Pmax = sr / 60;
    var fast = 1, read = -band().mid, xf = null;
    function band() {
      var L = Math.round(Math.min(P, sr * 0.012));
      // while a jump back fades over, the old head keeps reading for L samples: it gains
      // (r - 1) L on the voice, so the front keeps that much room (and half as much again)
      if (live) { var f = 6 + Math.ceil(1.5 * L * Math.max(0, fast - 1)); return { L: L, lo: f, mid: f, hi: f + 1.25 * P }; }
      var lo = L + 4, mid = lo + 1.5 * P;
      return { L: L, lo: lo, mid: mid, hi: mid + 1.5 * P };
    }
    function at(pos) { // 4-point cubic (Catmull-Rom) read
      var i = Math.floor(pos), f = pos - i;
      var a = buf[(i - 1) & mask], b = buf[i & mask], c = buf[(i + 1) & mask], d = buf[(i + 2) & mask];
      return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
    }
    return {
      process: function (x, y, r0, r1, period) {
        if (period > 0 && isFinite(period)) P = Math.max(Pmin, Math.min(Pmax, period));
        r0 = isFinite(r0) && r0 > 0 ? r0 : 1; r1 = isFinite(r1) && r1 > 0 ? r1 : r0;
        fast = Math.max(r0, r1);
        var n = x.length, B = band(), home = false;
        if (live && w - read > B.lo + 1) {
          home = true;
          for (var q = 0; q < n && home; q++) if (Math.abs(x[q]) > QUIET) home = false;
        }
        for (var k = 0; k < n; k++) {
          var r = r0 + (r1 - r0) * (k / n);
          buf[w & mask] = x[k]; w++;
          var d = w - read;
          if (home && !xf) {
            xf = { pos: read, left: B.L, len: Math.max(1, B.L) };
            read = w - B.lo; home = false;
          } else if (!xf && (d < B.lo || d > B.hi || d > N - 8)) {
            var step = Math.max(1, P), jump;
            if (live) jump = d < B.lo ? -step * Math.ceil((B.lo - d) / step) : step * Math.floor((d - B.lo) / step);
            else if (d < B.lo) jump = -step * Math.ceil((B.mid - d) / step);
            else jump = step * Math.ceil((d - B.mid) / step);
            if (w - (read + jump) > N - 8 || w - (read + jump) < 2) jump = (w - B.mid) - read; // lost: re-centre
            xf = { pos: read, left: B.L, len: Math.max(1, B.L) };
            read += jump;
          }
          var v = at(read);
          if (xf) {
            var a = xf.left / xf.len;
            v = v * (1 - a) + at(xf.pos) * a;
            xf.pos += r; xf.left--;
            if (xf.left <= 0) xf = null;
          }
          y[k] = v;
          read += r;
        }
      },
      latency: function () { return w - read; },
      nominal: function () { return band().mid; },
      reset: function () { buf.fill(0); w = 0; read = -band().mid; xf = null; }
    };
  }

  /* render(pcm, sr, frames, opts) -> {pcm: Float32Array, plan}
   * Tunes a recorded take. frames: the take's pitch frames {t, midi}, t = the
   * centre of each analysis window in seconds from the take's start. The
   * shifter's own delay is taken out, so the tuned take lines up with the
   * original. */
  function render(pcm, sr, frames, opts) {
    var pl = plan(frames, opts), n = pcm.length;
    var sh = shifter(sr);
    var periods = (frames || []).map(function (f) { return isFinite(f.midi) ? sr / (440 * Math.pow(2, (f.midi - 69) / 12)) : NaN; });
    var med = periods.filter(isFinite).sort(function (a, b) { return a - b; });
    var P0 = med.length ? med[med.length >> 1] : sr / 200;
    sh.process(new Float32Array(1), new Float32Array(1), 1, 1, P0); // settle the band on the take's typical period
    sh.reset();
    var delay = Math.round(sh.nominal());
    var src = new Float32Array(n + delay), out = new Float32Array(n + delay);
    src.set(pcm);
    var blk = 128, fi = 0, lastCorr = 0, lastP = P0;
    function corrAt(t) {
      while (fi + 1 < pl.length && pl[fi + 1].t <= t) fi++;
      if (!pl.length) return { c: 0, p: NaN };
      var a = pl[fi], b = pl[Math.min(pl.length - 1, fi + 1)];
      if (t <= a.t || b === a) return { c: a.corr, p: periods[fi] };
      var u = Math.min(1, (t - a.t) / Math.max(1e-6, b.t - a.t));
      return { c: a.corr + (b.corr - a.corr) * u, p: isFinite(periods[fi]) ? periods[fi] : periods[fi + 1] };
    }
    for (var s = 0; s < n + delay; s += blk) {
      var len = Math.min(blk, n + delay - s);
      var cur = corrAt(Math.max(0, s + len - delay) / sr); // the read head is `delay` behind the input
      var p = isFinite(cur.p) ? cur.p : lastP;
      var r0 = Math.pow(2, lastCorr / 12), r1 = Math.pow(2, cur.c / 12);
      var xi = src.subarray(s, s + len), yo = out.subarray(s, s + len);
      sh.process(xi, yo, r0, r1, p);
      lastCorr = cur.c; lastP = p;
    }
    return { pcm: out.slice(delay, delay + n), plan: pl, delay: delay / sr };
  }

  return { allowed: allowed, snap: snap, planner: planner, plan: plan, shifter: shifter, render: render, HYST: HYST };
});
